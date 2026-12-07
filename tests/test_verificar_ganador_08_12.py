# -*- coding: utf-8 -*-
"""«Verificar ganador» (08/12): marcar y deshacer quedan guardados, con su nota, el historial y la auditoría; el op_id repetido no duplica."""
import os
import tempfile

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-verif-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402

PERFILES = [{"id": f"J{i}", "display_name": f"Jugador {i}", "avatar_url": ""} for i in range(2)]


@pytest.fixture
def panel(monkeypatch, tmp_path):
    monkeypatch.setenv("SAGA_STORAGE_BACKEND", "sqlite")
    monkeypatch.setenv("SAGA_SQLITE_DB", str(tmp_path / "saga.sqlite3"))
    monkeypatch.setattr(main, "DATA_DIR", str(tmp_path))
    monkeypatch.setattr(main, "get_player_profiles", lambda cfg=None: PERFILES)
    monkeypatch.setattr(main, "admin_password_change_required", lambda: False)
    main.clear_admin_sessions()
    c = TestClient(main.app)
    c.cookies.set(main.ADMIN_SESSION_COOKIE, main.create_admin_session())
    return c


def test_marcar_deshacer_y_historial(panel):
    assert panel.post("/api/admin/verificacion", json={}).json()["jugadores"] == {}
    r = panel.post("/api/admin/verificacion/marcar", json={"profile_id": "J0", "nota": "Lo vi llegar al último nodo", "op_id": "op-aaaaaaaa-0001"}).json()
    assert r["verificado"] is True and r["nota"].startswith("Lo vi")
    # Reenvío con el mismo op_id: no suma al historial.
    panel.post("/api/admin/verificacion/marcar", json={"profile_id": "J0", "nota": "otra", "op_id": "op-aaaaaaaa-0001"})
    r = panel.post("/api/admin/verificacion/marcar", json={"profile_id": "J0", "verificado": False, "op_id": "op-aaaaaaaa-0002"}).json()
    assert r["verificado"] is False and len(r["historial"]) == 2
    est = panel.post("/api/admin/verificacion", json={}).json()["jugadores"]
    assert est["J0"]["verificado"] is False and "J1" not in est


def test_jugador_desconocido_y_sin_sesion(panel):
    assert panel.post("/api/admin/verificacion/marcar", json={"profile_id": "X"}).status_code == 404
    anonimo = TestClient(main.app)
    assert anonimo.post("/api/admin/verificacion", json={}).status_code == 403


def test_panel_verificar_en_mas_menu_y_tiempos():
    from pathlib import Path
    a = Path(__file__).resolve().parent.parent / "frontend" / "src" / "admin"
    mas = (a / "components/campo/MasDeCampo.tsx").read_text(encoding="utf-8")
    shell = (a / "components/AdminMissionControlShell.tsx").read_text(encoding="utf-8")
    assert "onAbrirEditor('verificar')" in mas and "panelEntrada('verificar'" in shell
    assert "onVerificar" in (a / "components/vestuario/TiemposPanel.tsx").read_text(encoding="utf-8")
    p = (a / "components/vestuario/VerificarGanadorPanel.tsx").read_text(encoding="utf-8")
    assert "Marcar como verificado" in p and "Deshacer verificación" in p and "slice(0, 3)" in p
