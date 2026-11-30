# -*- coding: utf-8 -*-
"""Panel «¿Listo para salir?»: 15 móviles con cobertura mixta durante hora y media (reloj simulado, por HTTP con TestClient).

Cada móvil es un modelo pequeño del de verdad: mide su parte cuando le toca, lo deja en SU cola (sólo uno esperando,
como parteDePreparacion.ts), y sólo cuando tiene red manda el latido y sube la cola. El panel sondea cada minuto con
`since`. Grupos:
- 5 con red siempre (vuelven a comprobar tras cambiar la misión);
- 3 que se preparan y se quedan sin red (su 100 % tiene que salir gris, nunca verde);
- 4 con red que va y viene: su parte se mide sin red y llega después con su hora original; a uno se le pierde la
  respuesta y repite el envío (no se duplica);
- 1 que nunca conecta («¿?»);
- 1 con red que no vuelve a comprobar tras cambiar la misión (ámbar);
- 1 con versión vieja y red a ratos.
Al final, las respuestas que recibió el panel se aplican con el módulo TS real (tests/js/listos_panel.cjs) y cada fila
tiene que decir la verdad: contacto, hora medida, cifras y misión. Se miden los bytes por parte y por refresco.
"""
import gzip
import json
import os
import shutil
import subprocess
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-listos15-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from backend.app.runtime import listos as _listos  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
ARNES = RAIZ / "tests" / "js" / "listos_panel.cjs"
IDS = [f"P{i:02d}" for i in range(15)]
PERFILES = [{"id": pid, "display_name": f"Jugador {pid[1:]}", "avatar_url": ""} for pid in IDS]
MINUTOS = 90
CAMBIO_DE_MISION = 40
VERSION = (RAIZ / "VERSION").read_text().strip()
BASE = {"v": VERSION, "a": 100, "m": 100, "t": 100, "z": 18, "mc": 1, "pj": 0, "s": 1, "pu": 1, "pc": 1, "pm": 1, "ps": 1}


def con_red(pid, minuto):
    n = IDS.index(pid)
    if n <= 4 or n == 13:
        return True
    if n <= 7:
        return minuto <= 10
    if n <= 9:
        return (minuto // 10) % 2 == 0
    if n <= 11:
        return ((minuto + 5) // 10) % 2 == 0
    if n == 12:
        return False
    return minuto % 3 == 0  # P14


def medidas(pid, mision):
    """Qué mide el móvil en cada minuto (None = no comprueba)."""
    n = IDS.index(pid)
    if n == 12:
        return {}
    if n <= 4:
        return {1: {**BASE, "mr": "R1"}, CAMBIO_DE_MISION + 5: {**BASE, "mr": "R2"}}
    if n <= 7:
        return {2: {**BASE, "mr": "R1"}}
    if n <= 11:
        # Bajando con red; la cámara se concede sin red en el minuto 12 (o 17): ese parte sale al volver la red.
        return {3: {**BASE, "mr": "R1", "t": 60, "pc": None}, 12 + (n % 2) * 5: {**BASE, "mr": "R1", "pc": 1}}
    if n == 13:
        return {5: {**BASE, "mr": "R1"}}
    return {4: {**BASE, "mr": "R1", "v": "0.0.1"}}


class Movil:
    def __init__(self, pid, cliente):
        self.pid = pid
        self.c = cliente
        self.cola = []  # eventos pendientes (sólo un parte esperando)
        self.previo = None  # (parte, minuto) del último encolado
        self.entregado = None  # (parte, hora_ms) del último que el servidor aceptó
        self.ultimo_contacto = None
        self.n = 0

    def medir(self, parte, minuto, ahora_ms):
        if self.previo and self.previo[0] == parte:
            return
        if self.previo and minuto - self.previo[1] < 3:
            return  # (el de verdad lo reintenta al acabar la espera; aquí no cambia antes)
        self.n += 1
        iso = datetime.fromtimestamp(ahora_ms / 1000, timezone.utc).isoformat().replace("+00:00", "Z")
        evento = {"client_event_id": f"{self.pid}:preparacion:{self.n}", "type": "preparacion", "source": "preparacion",
                  "payload": {**parte, "local_created_at": iso, "offline_at_creation": True}}
        self.cola = [e for e in self.cola if e["type"] != "preparacion"] + [evento]
        self.previo = (parte, minuto)

    def con_red(self, ahora_ms, perder_respuesta=False):
        main.clear_player_rate_limits()
        r = self.c.post("/api/heartbeat", json={"user": self.pid, "gps_status": "ok"})
        assert r.status_code == 200, r.text
        self.ultimo_contacto = ahora_ms
        if not self.cola:
            return 0
        cuerpo = {"user": self.pid, "events": self.cola, "client_sent_at_ms": ahora_ms}
        r = self.c.post("/api/events/sync", json=cuerpo)
        assert r.status_code == 200, r.text
        if perder_respuesta:
            return len(json.dumps(cuerpo))  # llegó, pero el móvil no se entera: lo repetirá
        for e in self.cola:
            self.entregado = ({k: v for k, v in e["payload"].items() if k in BASE or k == "mr"},
                              int(datetime.fromisoformat(e["payload"]["local_created_at"].replace("Z", "+00:00")).timestamp() * 1000))
        self.cola = []
        return len(json.dumps(cuerpo))


@pytest.fixture
def mundo(monkeypatch, tmp_path):
    monkeypatch.setenv("SAGA_STORAGE_BACKEND", "sqlite")
    monkeypatch.setenv("SAGA_SQLITE_DB", str(tmp_path / "saga.sqlite3"))
    for nombre in ("EVENT_LOG_DB", "POSITIONS_DB", "TIMERS_DB", "GAME_DB", "ANTI_CHEAT_DB"):
        monkeypatch.setattr(main, nombre, str(tmp_path / f"{nombre.lower()}.json"))
    monkeypatch.setattr(main, "MATCH_LOG_DB", str(tmp_path / "match_log.sqlite3"))
    monkeypatch.setattr(main, "DATA_DIR", str(tmp_path))
    monkeypatch.setattr(main, "get_player_profiles", lambda cfg=None: PERFILES)
    monkeypatch.setattr(main, "resolve_known_player_profile",
                        lambda user, cfg=None: next((p for p in PERFILES if p["id"] == user), None))
    monkeypatch.setattr(main, "admin_password_change_required", lambda: False)
    mision = {"rev": "R1"}
    monkeypatch.setattr(main, "mission_revision", lambda cfg=None, stages_rev=None: mision["rev"])
    monkeypatch.setattr(_listos, "_CONTACTO", {})
    reloj = {"t": float(int(time.time()) - MINUTOS * 60 - 3600)}
    monkeypatch.setattr(time, "time", lambda: reloj["t"])
    main.clear_admin_sessions()
    return mision, reloj


@pytest.mark.slow  # ~35 s: unas 2.000 peticiones (`pytest -m slow tests/test_listos_15_jugadores.py`)
def test_quince_moviles_con_cobertura_mixta_acaban_con_la_verdad(mundo, tmp_path):
    mision, reloj = mundo
    panel = TestClient(main.app)
    panel.cookies.set(main.ADMIN_SESSION_COOKIE, main.create_admin_session())
    moviles = {}
    for pid in IDS:
        c = TestClient(main.app)
        c.cookies.set(main.PLAYER_SESSION_COOKIE, main.player_session_security.create_player_session_token(
            pid, ttl_seconds=86400, secret=main.get_session_signing_secret()))
        moviles[pid] = Movil(pid, c)

    respuestas, bytes_panel, bytes_subidas, perdidas = [], [], [], 0
    peticion = {}
    inicio = reloj["t"]
    for minuto in range(MINUTOS):
        reloj["t"] = inicio + minuto * 60
        ahora_ms = int(reloj["t"] * 1000)
        if minuto == CAMBIO_DE_MISION:
            mision["rev"] = "R2"
        for pid, m in moviles.items():
            parte = medidas(pid, mision).get(minuto)
            if parte:
                m.medir(parte, minuto, ahora_ms)
            if con_red(pid, minuto):
                # Al P08 se le pierde la respuesta de su primera subida con el parte medido sin red: la repite.
                perder = pid == "P08" and minuto == 20
                perdidas += perder
                enviado = m.con_red(ahora_ms, perder_respuesta=perder)
                if enviado:
                    bytes_subidas.append(enviado)
        reloj["t"] += 30  # el panel, medio minuto después
        r = panel.post("/api/admin/listos", json=peticion)
        assert r.status_code == 200
        bytes_panel.append(len(r.content))
        j = r.json()
        respuestas.append(j)
        peticion = {"since": j["s"], "h": j.get("h", peticion.get("h")), "mr": j.get("mr", peticion.get("mr"))}

    ahora_ms = respuestas[-1]["s"]
    ruta = tmp_path / "respuestas.json"
    ruta.write_text(json.dumps({"respuestas": respuestas, "ahoraMs": ahora_ms}), encoding="utf-8")

    # La verdad, del lado de los móviles.
    verdad = {}
    for pid, m in moviles.items():
        if m.ultimo_contacto is None:
            contacto = "nunca"
        else:
            hace = ahora_ms - m.ultimo_contacto
            contacto = "verde" if hace < 5 * 60_000 else "ambar" if hace < 60 * 60_000 else "gris"
        verdad[pid] = {"contacto": contacto, "entregado": m.entregado}

    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin Node o sin frontend/node_modules: no se puede aplicar con el módulo TS")
    proceso = subprocess.run([node, str(ARNES), str(ruta)], capture_output=True, text=True, encoding="utf-8",
                             timeout=120, cwd=str(RAIZ))
    assert proceso.returncode == 0, proceso.stderr[-3000:]
    filas = {f["id"]: f for f in json.loads(proceso.stdout)}

    for pid in IDS:
        f, v = filas[pid], verdad[pid]
        assert f["contacto"] == v["contacto"], (pid, f, v)
        if v["entregado"] is None:
            assert f["parte"] is None and f["descarga"] is None, (pid, f)
            continue
        parte, medido = v["entregado"]
        assert f["medidoMs"] == medido, (pid, f["medidoMs"], medido)
        assert {k: f["parte"].get(k) for k in parte} == parte, (pid, f["parte"], parte)
        assert f["mision"] == (parte["mr"] != mision["rev"]), pid

    # Lo que tiene que enseñar cada grupo.
    assert all(filas[p]["clase"] == "listo" and filas[p]["contacto"] == "verde" for p in IDS[:5])
    for p in IDS[5:8]:  # preparados y sin red desde el minuto 10: 100 % en gris, sin noticias
        assert filas[p]["contacto"] == "gris" and filas[p]["grises"] and filas[p]["descarga"] == 100
        assert filas[p]["clase"] == "sin_noticias" and filas[p]["mision"] is True
    for p in IDS[8:12]:  # el parte medido sin red llegó con su hora (cámara concedida)
        assert filas[p]["parte"]["pc"] == 1
    assert filas["P12"]["contacto"] == "nunca" and filas["P12"]["clase"] == "sin_noticias"
    assert filas["P13"]["contacto"] == "verde" and filas["P13"]["mision"] is True and filas["P13"]["clase"] == "problema"
    assert filas["P14"]["clase"] == "problema"
    assert perdidas == 1
    doc = main.load_document(os.path.join(main.DATA_DIR, "preparacion.json"), "preparacion", {})
    assert sorted(doc["j"]) == sorted(p for p in IDS if verdad[p]["entregado"])

    # Bytes: con gente conectada cada refresco trae sus «último contacto» (unas decenas de bytes); el panel quieto, sólo
    # la hora (test_listos_para_salir.py). Lo que cambia de verdad (partes, la misión) lo sube a pocos cientos.
    completa = panel.post("/api/admin/listos", json={}).content
    medida = {
        "refresco_medio": round(sum(bytes_panel[1:]) / (len(bytes_panel) - 1)),
        "refresco_max": max(bytes_panel[1:]),
        "refresco_min": min(bytes_panel[1:]),
        "primera_carga": bytes_panel[0],
        "completa_json": len(completa),
        "completa_gzip": len(gzip.compress(completa)),
        "subida_con_parte_media": round(sum(bytes_subidas) / len(bytes_subidas)),
    }
    print("\nBYTES", json.dumps(medida))
    (tmp_path.parent / "listos_bytes.json").write_text(json.dumps(medida), encoding="utf-8")
    assert medida["refresco_medio"] < 200
    assert medida["refresco_medio"] * 10 < medida["completa_json"]
