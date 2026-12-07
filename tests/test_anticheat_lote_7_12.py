# -*- coding: utf-8 -*-
"""07/12: las sospechas del antitrampas se escriben en lote y un fallo de escritura no tumba nada.

Con quince móviles sincronizando a la vez, `anti_cheat.json` (un fichero global reescrito entero por sospecha, bajo un
cerrojo de 5 s) daba 503 en /api/events/sync. Ahora: una escritura por tanda y, si no se puede, se guardan en memoria.
"""
import os
import tempfile

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-lote-"))

import pytest  # noqa: E402

from backend.app.runtime import anti_cheat as ac  # noqa: E402


@pytest.fixture
def db(tmp_path):
    ac._pendientes.clear()
    return str(tmp_path / "anti_cheat.json")


def _contar_escrituras(monkeypatch):
    llamadas = []
    real = ac.update_json

    def espia(ruta, defecto, f):
        llamadas.append(ruta)
        return real(ruta, defecto, f)

    monkeypatch.setattr(ac, "update_json", espia)
    return llamadas


def test_sin_lote_se_escribe_al_momento(db):
    ac.record_suspicion(db, "A", "x")
    assert len(ac.list_suspicions(db, "A")["A"]) == 1


def test_una_tanda_entera_es_una_sola_escritura(db, monkeypatch):
    llamadas = _contar_escrituras(monkeypatch)
    with ac.lote_de_sospechas():
        for i in range(6):
            ac.record_suspicion(db, "A" if i % 2 else "B", f"r{i}")
        assert llamadas == [], "dentro del lote no se escribe"
    assert len(llamadas) == 1
    todo = ac.list_suspicions(db)
    assert len(todo["A"]) == 3 and len(todo["B"]) == 3
    assert [e["reason"] for e in todo["A"]] == ["r1", "r3", "r5"], "en orden"


def test_sin_nada_nuevo_no_se_toca_el_fichero(db, monkeypatch):
    llamadas = _contar_escrituras(monkeypatch)
    with ac.lote_de_sospechas():
        pass
    assert llamadas == []


def test_si_el_fichero_no_se_deja_no_lanza_y_no_se_pierde_nada(db, monkeypatch):
    real = ac.update_json

    def cae(*a, **k):
        raise TimeoutError("Timed out waiting for JSON lock")

    monkeypatch.setattr(ac, "update_json", cae)
    with ac.lote_de_sospechas():
        ac.record_suspicion(db, "A", "uno")
        ac.record_suspicion(db, "A", "dos")
    ac.record_suspicion(db, "B", "tres")  # fuera de lote, también sin lanzar
    assert sum(len(v) for v in ac._pendientes.values()) == 3

    monkeypatch.setattr(ac, "update_json", real)
    todo = ac.list_suspicions(db)  # una lectura del panel vuelca lo pendiente
    assert [e["reason"] for e in todo["A"]] == ["uno", "dos"] and [e["reason"] for e in todo["B"]] == ["tres"]
    assert not any(ac._pendientes.values())


def test_la_muestra_y_la_racha_no_tumban_un_avance(db, monkeypatch):
    def cae(*a, **k):
        raise TimeoutError("lock")

    monkeypatch.setattr(ac, "update_json", cae)
    ac._registrar_muestra(db, "juego", 1234)
    assert ac._bump_speed_streak(db, "A") == 1
