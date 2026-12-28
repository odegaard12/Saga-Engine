"""27/12: ninguna ruta de la API contesta a un desconocido. Se recorren TODAS, así que una nueva sin puerta hace fallar esto."""
import json
import os
import re
import subprocess
import tempfile
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-rutas-"))

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402
from ruta_de_proba import preparar_mision  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
ADMIN = RAIZ / "frontend" / "src" / "admin"


def _rutas():
    return sorted(
        (metodo.upper(), ruta)
        for ruta, metodos in main.app.openapi()["paths"].items()
        for metodo in metodos
        if ruta.startswith("/api/")
    )


@pytest.fixture
def sitio(monkeypatch, tmp_path):
    preparar_mision(monkeypatch, tmp_path)
    yield
    main.set_mission_password("")
    main.MISSION_UNLOCK_ATTEMPTS.clear()


def _abiertas(rutas):
    cliente = TestClient(main.app, raise_server_exceptions=False)
    malas = []
    for metodo, ruta in rutas:
        r = cliente.request(metodo, re.sub(r"\{[^}]+\}", "1", ruta), json=None if metodo == "GET" else {},
                            headers={"Origin": "http://testserver"})
        if r.status_code not in (401, 403):
            malas.append((metodo, ruta, r.status_code))
    return malas


def test_con_clave_de_mision_un_desconocido_no_saca_nada(sitio):
    main.set_mission_password("clave-de-mision-123")
    rutas = [r for r in _rutas() if r[1] not in main.API_SIN_CLAVE]
    assert len(rutas) > 90
    assert _abiertas(rutas) == []


def test_sin_clave_el_panel_sigue_cerrado(sitio):
    rutas = [r for r in _rutas() if r[1].startswith("/api/admin") and r[1] not in ("/api/admin/login", "/api/admin/logout")]
    assert len(rutas) > 40
    assert _abiertas(rutas) == []


def test_los_buscadores_del_panel():
    salida = subprocess.run(["node", "tests/js/filtrar_texto.cjs"], cwd=RAIZ, capture_output=True, text=True,
                            encoding="utf-8", timeout=60)
    assert salida.returncode == 0, salida.stderr
    assert json.loads(salida.stdout) == [True, True, True, True, False, True]
    leer = lambda nombre: (ADMIN / "components" / f"{nombre}.tsx").read_text(encoding="utf-8")  # noqa: E731
    assert 'role="search"' in leer("BarraDeNodos") and 'role="search"' in leer("Fila")  # `Buscador`, el de los apartados
    for panel in ("FamiliesPanel", "ObjectsPanel", "PlayersPanel"):
        assert "<Buscador" in leer(panel), panel


def test_el_panel_no_baja_de_12_px():
    pequenas = [
        f"{f.name}: {m}"
        for f in sorted((ADMIN / "styles").glob("*.css"))
        for m in re.findall(r"font-size:\s*(?:[1-9]|1[01])(?:\.\d+)?px", f.read_text(encoding="utf-8"))
    ]
    assert pequenas == []
