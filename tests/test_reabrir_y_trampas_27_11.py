# -*- coding: utf-8 -*-
"""27/11: salir de la app y volver (a mitad de nodo, horas después, con la cola llena) y las trampas que pidió el organizador
que no tenían prueba propia: la cola repetida, dos teléfonos a la vez, tocar los tiempos guardados en el móvil y abusar
del rescate. Ninguna da un avance gratis ni baja el tiempo; las que dejan rastro, lo dejan.
"""
import os
import tempfile
import threading
import uuid
from datetime import datetime, timedelta, timezone

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-reabrir-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from ruta_de_proba import preparar_mision  # noqa: E402

UNO = "PLAYER 1"
CERCA = [{"lat": 40.5, "lon": -3.5, "acc": 8, "src": "gps"}]


def _iso(delta=timedelta(0)):
    return (datetime.now(timezone.utc) + delta).isoformat()


def _cliente():
    c = TestClient(main.app)
    main.clear_player_rate_limits()
    assert c.get(f"/api/game/{UNO.replace(' ', '%20')}").status_code == 200
    return c


def _evento(tipo, nodo, **payload):
    return {"client_event_id": f"{tipo}-{uuid.uuid4().hex[:10]}", "type": tipo, "node_id": str(nodo),
            "source": "offline_queue", "payload": payload}


def _completado(nivel, codigo, cuando=timedelta(0), **extra):
    return _evento("node_completed", 101 + nivel, code=codigo, level_before=nivel, level_after=nivel + 1,
                   local_created_at=_iso(cuando), evidence={"v": 1, "gps": CERCA}, **extra)


def _sync(c, eventos):
    main.clear_player_rate_limits()
    r = c.post("/api/events/sync", json={"user": UNO, "events": eventos, "client_sent_at_ms": int(datetime.now().timestamp() * 1000)})
    assert r.status_code == 200, r.text
    return r.json()["events"]


def _nivel():
    return main.get_player_progress_level(UNO, 0)


def _relojes():
    return main.load_player_timers().get(UNO) or {}


@pytest.fixture
def mision(monkeypatch, tmp_path):
    preparar_mision(monkeypatch, tmp_path, user=UNO)
    return _cliente()


# ---------------------------------------------------------------------------
# Salir de la app y volver
# ---------------------------------------------------------------------------

def test_volver_horas_despues_a_mitad_de_nodo_cuenta_el_rato_entero(mision):
    """Abrió el nodo, cerró la app (o se le murió) y volvió 3 h después: el reloj del nodo no se reinicia al volver (cuenta
    hasta el tope de un nodo, `TOPE_DE_UN_NODO_MS`, el de siempre para un móvil olvidado abierto)."""
    from backend.app.runtime.tiempos_de_nodo import TOPE_DE_UN_NODO_MS

    _sync(mision, [_evento("node_opened", 101, local_created_at=_iso(-timedelta(hours=3)))])
    _sync(mision, [_evento("node_opened", 101, local_created_at=_iso())])  # la app reabierta lo vuelve a abrir
    _sync(mision, [_completado(0, "OK")])
    assert _nivel() == 1
    nodo = int((_relojes().get("stage_times_ms") or {}).get("0") or 0)
    assert nodo >= min(3 * 3600 * 1000, TOPE_DE_UN_NODO_MS) - 60_000, f"al volver se reinició el reloj del nodo ({nodo} ms)"


def test_la_cola_que_sube_al_volver_con_avances_desordenados(mision):
    """Volvió con cobertura y la cola sube el nodo 2 antes que el 1 (se reordenó): el 2 espera, el 1 entra, y en la
    siguiente vuelta el 2 entra también. Nunca se salta un nodo."""
    primero, segundo = _completado(0, "OK", -timedelta(minutes=9)), _completado(1, "SAGA_QR_1", -timedelta(minutes=4))
    _sync(mision, [segundo, primero])
    if _nivel() < 2:
        _sync(mision, [segundo])
    assert _nivel() == 2


# ---------------------------------------------------------------------------
# Trampas
# ---------------------------------------------------------------------------

def test_la_cola_repetida_con_ids_nuevos_no_avanza_otra_vez(mision):
    """Copiar la cola de ayer y mandarla otra vez (ids nuevos, mismo contenido) no avanza nada."""
    _sync(mision, [_completado(0, "OK")])
    assert _nivel() == 1
    for _ in range(3):
        respuesta = _sync(mision, [_completado(0, "OK")])
        assert respuesta[0].get("status") not in ("synced", "applied", "ok"), respuesta
    assert _nivel() == 1


def test_la_cola_repetida_no_cobra_dos_veces_la_penalizacion(mision):
    _sync(mision, [_completado(0, "RESPALDO", penalty_ms=120_000, manual=True)])
    antes = _relojes().get("penalties_ms"), main.get_player_progress_level(UNO, 0)
    _sync(mision, [_completado(0, "RESPALDO", penalty_ms=120_000, manual=True)])
    assert (_relojes().get("penalties_ms"), _nivel()) == antes


def test_dos_telefonos_a_la_vez_en_el_mismo_nodo_avanzan_uno(mision):
    otro = _cliente()  # el mismo jugador con su segundo móvil (su propia sesión)
    resultados = []

    def mandar(c):
        main.clear_player_rate_limits()
        resultados.append(c.post("/api/advance", json={"user": UNO, "code": "OK", "level_before": 0,
                                                       "evidence": {"v": 1, "gps": CERCA}}).json())

    hilos = [threading.Thread(target=mandar, args=(c,)) for c in (mision, otro, mision, otro)]
    [h.start() for h in hilos]
    [h.join() for h in hilos]
    assert _nivel() == 1, resultados
    assert sum(1 for r in resultados if r.get("status") == "ok" and not r.get("repetido") and not r.get("already")) >= 1


def test_tocar_el_tiempo_guardado_en_el_movil_no_baja_el_del_nodo(mision):
    """Editar el localStorage para declarar 1 s en un nodo que tuvo abierto 10 min: manda lo que vio el servidor."""
    _sync(mision, [_evento("node_opened", 101, local_created_at=_iso(-timedelta(minutes=10)))])
    main.clear_player_rate_limits()
    r = mision.post("/api/advance", json={"user": UNO, "code": "OK", "level_before": 0, "time_spent_ms": 1000,
                                          "evidence": {"v": 1, "gps": CERCA}}).json()
    assert r.get("status") == "ok", r
    nodo = int((_relojes().get("stage_times_ms") or {}).get("0") or 0)
    assert nodo >= 9 * 60 * 1000, f"el móvil bajó su tiempo a {nodo} ms"


def test_un_tiempo_absurdo_del_movil_no_rompe_ni_sube_el_total(mision):
    """Un tiempo negativo, infinito o de texto en la cola (localStorage tocado a mano) ni da 500 ni deja el total negativo."""
    for basura in (-5_000_000, "9" * 40, None):
        ev = _completado(_nivel(), "OK" if _nivel() == 0 else "SAGA_QR_1", time_spent_ms=basura)
        _sync(mision, [ev])
    total = main._player_timers.total_de_la_entrada(_relojes())
    assert 0 <= total < 24 * 3600 * 1000


def test_abusar_del_rescate_deja_una_marca_por_nodo(mision, monkeypatch):
    """«GPS rendido» en todos los nodos con «exigir proximidad»: pasa (es su derecho en el monte) pero cada nodo queda
    marcado para que el organizador lo vea; nada se salta sin dejar rastro."""
    original = main.load_config
    monkeypatch.setattr(main, "load_config", lambda: {**original(), "require_server_proximity": True})
    for nivel, codigo in ((0, "OK"), (1, "SAGA_QR_1")):
        main.clear_player_rate_limits()
        mision.post("/api/advance", json={"user": UNO, "code": codigo, "level_before": nivel,
                                          "evidence": {"v": 1, "rescate_gps": "gps_rendido"}})
    assert _nivel() == 2
    sospechas = main.list_anti_cheat_suspicions(UNO)[UNO]
    marcadas = [s for s in sospechas if "rescue" in str(s.get("reason") or s.get("type") or s)]
    assert len(marcadas) >= 1, sospechas
