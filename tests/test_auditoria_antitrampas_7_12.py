# -*- coding: utf-8 -*-
"""Auditoría 7/12 del antitrampas y de la cola: lo que un tramposo prueba contra el servidor de verdad.

Va con los interruptores de producción (el `conftest` apaga «el aviso OK exige entrada» y «punto de control sin GPS
paga» para que las demás pruebas avancen a pelo; aquí van encendidos, como en la ruta). Cada prueba es un ataque y
dice qué pasa:

* se REPELE (la petición no avanza nada), o
* pasa PORQUE EL MÓVIL ES QUIEN MANDA los datos (sin red, lo único que hay es lo que dice el móvil), pero deja rastro.
  Esto último no es un fallo que se pueda cerrar sin criptografía: queda escrito aquí para que nadie crea que el
  servidor lo impide (ver docs/seguridad.md).
"""
import os
import random
import tempfile
import time
from datetime import datetime, timezone

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-auditoria-7-12-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from ruta_de_proba import preparar_mision, ruta_de_seis_nodos  # noqa: E402

UNO = "PLAYER 1"
# Un código por nodo de `ruta_de_seis_nodos`: punto de control, QR, y cuatro minijuegos con el aviso interno «OK».
CODIGOS = ["OK", "SAGA_QR_1", "OK", "OK", "OK", "OK"]


def _iso(ms):
    return datetime.fromtimestamp(ms / 1000, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


@pytest.fixture
def c(monkeypatch, tmp_path):
    preparar_mision(monkeypatch, tmp_path)
    nodos = ruta_de_seis_nodos()
    # Nodo 1 como los QR reales: «qr_collectible» con su pegatina y un respaldo.
    nodos[1]["minigame"] = {"type": "signal_hunt", "config": {"game_id": "qr_collectible", "fallback_code": "RESPALDO1"}}
    nodos[1]["config"] = {"game_id": "qr_collectible", "fallback_code": "RESPALDO1"}
    main.save_stages(main.STAGES_DB, nodos)
    monkeypatch.setattr(main, "EXIGIR_ENTRADA_PARA_OK", True)
    monkeypatch.setattr(main, "COBRAR_CHECKPOINT_SIN_GPS", True)
    main.set_player_progress_level(UNO, 0)
    cl = TestClient(main.app)
    assert cl.get("/api/game/PLAYER%201").status_code == 200
    return cl


def _evento(i, base, con_apertura=True, evidencia_extra=None):
    t = base + i * 120_000
    evidencia = dict(evidencia_extra or {})
    if con_apertura:
        evidencia["abierto_ms"] = t - 40_000
    return {
        "client_event_id": f"ev{i}",
        "type": "node_completed",
        "payload": {
            "code": CODIGOS[i], "level_before": i, "time_spent_ms": 40_000,
            "penalty_ms": 5000 if i == 3 else 0, "local_created_at": _iso(t), "evidence": evidencia,
        },
    }


def _sync(c, eventos):
    main.clear_player_rate_limits()
    r = c.post("/api/events/sync", json={"user": UNO, "events": eventos})
    assert r.status_code == 200, r.text
    return r.json()["events"]


def _nivel():
    return main.get_player_progress_level(UNO, 0)


# --- Lo que se REPELE ----------------------------------------------------------------------------------------------

def test_la_sesion_de_un_jugador_no_vale_para_actuar_como_otro(c):
    for ruta, cuerpo in (
        ("/api/advance", {"code": "OK", "level_before": 0}),
        ("/api/events/sync", {"events": []}),
        ("/api/heartbeat", {"lat": 40.5, "lon": -3.5}),
        ("/api/reaccion", {"mensaje": "x"}),
        ("/api/desbloqueos/comprar", {"clave": "x"}),
    ):
        main.clear_player_rate_limits()
        r = c.post(ruta, json={"user": "PLAYER 2", **cuerpo})
        assert r.status_code == 403, (ruta, r.status_code)


def test_un_lote_de_oks_sin_entrar_en_ningun_nodo_no_avanza_nada(c):
    base = int(time.time() * 1000) - 3_600_000
    eventos = [_evento(i, base, con_apertura=False) for i in range(6)]
    resultado = _sync(c, eventos)
    assert all(e["status"] == "failed" for e in resultado), resultado
    assert _nivel() == 0
    assert not (main.load_player_timers().get(UNO) or {}).get("finished_at")


def test_un_gps_manual_inventado_en_la_evidencia_no_abre_el_modo_prueba(c):
    # `src: manual` sólo vale con la sesión del panel o la posición simulada del propio servidor: puesto a mano en la
    # evidencia, se descarta (y queda anotado) y el «OK» sin entrar sigue sin valer.
    ahora = int(time.time() * 1000)
    main.clear_player_rate_limits()
    r = c.post("/api/advance", json={
        "user": UNO, "code": "OK", "level_before": 0, "time_spent_ms": 1000,
        "evidence": {"gps": [{"src": "manual", "lat": 40.5, "lon": -3.5, "acc": 5, "t": ahora}]},
    }).json()
    assert r["status"] == "fail", r
    assert _nivel() == 0


def test_el_codigo_de_otro_nodo_no_supera_este(c):
    base = int(time.time() * 1000) - 3_600_000
    # En el nodo 0 (punto de control), la pegatina del nodo 1 no vale.
    mal = _evento(0, base)
    mal["payload"]["code"] = "SAGA_QR_1"
    mal["client_event_id"] = "mal0"
    assert _sync(c, [mal])[0]["status"] == "failed"
    assert _nivel() == 0
    # Y el «OK» de un minijuego no supera una pegatina QR (nodo 1).
    assert _sync(c, [_evento(0, base)])[0]["status"] == "synced"
    pelado = _evento(1, base)
    pelado["payload"]["code"] = "OK"
    assert _sync(c, [pelado])[0]["status"] == "failed"
    assert _nivel() == 1


def test_tras_un_rechazo_por_no_haber_entrado_se_recupera_entrando_de_verdad(c):
    base = int(time.time() * 1000) - 3_600_000
    assert _nivel() == 0
    # Sube un nodo 0 correcto y un nodo 2 (minijuego, «OK») sin apertura: se rechaza, no avanza.
    _sync(c, [_evento(0, base), _evento(1, base)])
    assert _nivel() == 2
    sin = _evento(2, base, con_apertura=False)
    assert _sync(c, [sin])[0]["status"] == "failed"
    assert _nivel() == 2
    # El jugador abre el nodo de verdad (llega el aviso de apertura) y vuelve a intentarlo con un evento nuevo.
    abre = {"client_event_id": "ab2", "type": "node_opened", "node_id": "103", "payload": {"local_created_at": _iso(base + 240_000 - 30_000)}}
    reintento = _evento(2, base, con_apertura=False)
    reintento["client_event_id"] = "ev2-bis"
    estados = [e["status"] for e in _sync(c, [abre, reintento])]
    assert estados[-1] == "synced", estados
    assert _nivel() == 3


def test_una_hora_en_el_futuro_se_recorta_y_se_anota(c):
    ahora = int(time.time() * 1000)
    futuro = ahora + 86_400_000
    ev = {"client_event_id": "f0", "type": "node_completed", "payload": {
        "code": "OK", "level_before": 0, "time_spent_ms": 1000, "local_created_at": _iso(futuro),
        "evidence": {"abierto_ms": futuro - 1000},
    }}
    _sync(c, [ev])
    registro = main.load_player_timers()[UNO]["nodos"]["0"]
    assert registro["completed_at_ms"] <= int(time.time() * 1000) + 1000
    assert registro["sospechoso"] is True


# --- Lo que pasa porque el móvil es quien manda, pero deja rastro ----------------------------------------------------

def test_una_ruta_fabricada_con_aperturas_inventadas_avanza_pero_deja_rastro(c):
    """Sin red el servidor sólo tiene lo que dice el móvil: quien fabrique la cola entera (con su `abierto_ms`) la
    termina. Lo que sí hace el servidor: pone suelo al tiempo de cada minijuego sin apertura propia, cobra los puntos de
    control sin GPS y deja el avance marcado como sospechoso para que el organizador lo vea ANTES de dar un premio."""
    base = int(time.time() * 1000) - 3_600_000
    _sync(c, [_evento(i, base) for i in range(6)])
    assert _nivel() == 6  # no se puede impedir sin firmar la partida en el móvil
    t = main.load_player_timers()[UNO]
    nodos = t["nodos"]
    sospechosos = [k for k, v in nodos.items() if v.get("sospechoso")]
    assert len(sospechosos) >= 4, nodos
    assert int(t.get("penalties_ms") or 0) >= 60_000  # el punto de control sin GPS paga el precio del respaldo


# --- Cola: orden, duplicados y dos móviles -------------------------------------------------------------------------

@pytest.mark.parametrize("semilla", range(5))
def test_la_cola_en_desorden_y_con_repetidos_acaba_igual_y_no_cobra_dos_veces(c, semilla):
    base = int(time.time() * 1000) - 3_600_000
    eventos = [_evento(i, base) for i in range(6)]
    azar = random.Random(semilla)
    for _ in range(12):
        main.clear_player_rate_limits()
        if azar.random() < 0.3:
            i = azar.randrange(6)
            c.post("/api/advance", json={
                "user": UNO, "code": CODIGOS[i], "level_before": i, "time_spent_ms": 40_000,
                "penalty_ms": 5000 if i == 3 else 0, "evidence": {"abierto_ms": int(time.time() * 1000) - 40_000},
            })
            continue
        _sync(c, [azar.choice(eventos) for _ in range(azar.randint(1, 5))])
        assert 0 <= _nivel() <= 6
    _sync(c, eventos)
    assert _nivel() == 6
    t = main.load_player_timers()[UNO]
    assert len(t["nodos"]) == 6
    assert int(t.get("penalties_ms") or 0) == sum(int(v.get("penalty_ms") or 0) for v in t["nodos"].values())
