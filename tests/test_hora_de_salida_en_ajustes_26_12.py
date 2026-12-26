"""Guardar un ajuste no puede borrar la hora de salida (26/12).

El formulario de Ajustes se rellena con la configuración de la vista de administración: todo lo que el panel vuelve a
mandar al guardar tiene que venir en ella, o se manda vacío y se pierde.
"""

import re
from pathlib import Path

from fastapi.testclient import TestClient

import main


def test_todo_lo_que_ajustes_guarda_le_llega_al_abrir(monkeypatch):
    cfg = {**main.load_config(), "mission_launch_at": "2030-05-01T09:00"}
    monkeypatch.setattr(main, "load_config", lambda *a, **k: dict(cfg))
    monkeypatch.setattr(main, "admin_password_change_required", lambda: False)
    c = TestClient(main.app)
    c.cookies.set(main.ADMIN_SESSION_COOKIE, main.create_admin_session())
    config = c.post("/api/admin/react-overview", json={}).json()["config"]
    assert config["mission_launch_at"].startswith("2030-05-01T09:00")

    app = Path("frontend/src/admin/AdminApp.tsx").read_text(encoding="utf-8")
    cuerpo = app[app.index("function buildMissionConfigPayload") : app.index("async function saveMissionSettings")]
    guardados = set(re.findall(r"^ {6}(\w+):", cuerpo, re.M)) | {"mission_launch_at", "map_center"}
    assert len(guardados) > 10
    assert not guardados - set(config)
