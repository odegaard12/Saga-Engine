# -*- coding: utf-8 -*-
"""04/12 (decisión del organizador): la clave de misión vale tecleada en MAYÚSCULAS, minúsculas o por grupos, en UN
solo intento (el móvil ya no prueba variantes, ver test_entrada_codigo_2_12.py)."""
import os
import tempfile

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-clave-mayus-"))

from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402

CLAVE = "Faro-de-cabo26"


def _preparar(monkeypatch, tmp_path):
    monkeypatch.setattr(main, "MISSION_AUTH_DB", str(tmp_path / "mission_auth.json"))
    monkeypatch.setattr(main, "MISSION_UNLOCK_ATTEMPTS", {})


def test_mayusculas_minusculas_y_espacios_abren(monkeypatch, tmp_path):
    _preparar(monkeypatch, tmp_path)
    main.set_mission_password(CLAVE)
    for tecleado in (CLAVE, "FARO-DE-CABO26", "faro-de-cabo26", "FARO-DE-CA BO26", " faro-DE-cabo26 "):
        assert main.check_mission_password(tecleado), tecleado
    for malo in ("FARO-DE-CABO27", "FARODECABO26", ""):
        assert not main.check_mission_password(malo), malo


def test_clave_guardada_antes_vale_en_mayusculas_y_se_completa(monkeypatch, tmp_path):
    _preparar(monkeypatch, tmp_path)
    main.set_mission_password("acdef34mqr")
    viejo = {k: v for k, v in main.load_mission_auth().items() if k != "hash_normalizado"}
    main.save_mission_auth(viejo)  # como la guardaba la versión anterior
    assert main.check_mission_password("ACDEF34MQR")
    assert main.load_mission_auth().get("hash_normalizado")
    assert main.check_mission_password("ACDEF 34MQR")


def test_el_endpoint_cuenta_un_solo_fallo_por_pulsacion(monkeypatch, tmp_path):
    _preparar(monkeypatch, tmp_path)
    main.set_mission_password(CLAVE)
    cliente = TestClient(main.app)
    assert cliente.post("/api/mission/unlock", json={"password": "FARO-DE-CABO26"}).status_code == 200
    cliente = TestClient(main.app)
    assert cliente.post("/api/mission/unlock", json={"password": "OTRA COSA"}).status_code == 403
