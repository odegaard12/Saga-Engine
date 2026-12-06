# -*- coding: utf-8 -*-
"""Crear un nodo pulsando en el mapa del panel (05/12).

Antes, al aceptar «¿Crear nodo aquí?» el nodo ya existía y se abría el selector de tipo, sin X ni Escape. Ahora el tipo
se elige en la misma ventanita y NO se crea nada hasta «Crear»; X, Escape, pulsar fuera y «Descartar» cierran sin dejar
rastro.

Comportamiento: tests/js/crear_nodo_en_mapa.cjs (lib/nodoPorCrear.ts tal cual). Cableado: código fuente del panel.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
FRONT = RAIZ / "frontend"
ADMIN = FRONT / "src" / "admin"


def leer(ruta: Path) -> str:
    return ruta.read_text(encoding="utf-8")


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node:
        pytest.skip("sin node")
    if not (FRONT / "node_modules" / "typescript").exists():
        pytest.skip("frontend/node_modules sin instalar")
    r = subprocess.run(
        [node, str(RAIZ / "tests" / "js" / "crear_nodo_en_mapa.cjs")],
        capture_output=True, text=True, encoding="utf-8", timeout=60,
    )
    assert r.returncode == 0, r.stderr
    return json.loads(r.stdout)


def test_abrir_y_cancelar_no_crea_nada(js):
    assert js["abrirYCancelar"] == {"creados": [], "abierta": False}
    assert js["elegirYCancelar"] == {"creados": [], "abierta": False}


def test_sin_tipo_crear_no_hace_nada(js):
    assert js["confirmarSinTipo"]["creados"] == []
    assert js["confirmarSinAbrir"]["creados"] == []


def test_crear_crea_uno_con_su_tipo_y_cierra(js):
    assert js["confirmarConTipo"] == {"creados": [{"lat": 42.6, "lon": -8.7, "tipo": "llegada"}], "abierta": False}
    assert js["tipos"] == ["llegada", "minijuego", "coleccionable", "qr"]


def _funcion(codigo: str, nombre: str) -> str:
    inicio = codigo.index(f"  function {nombre}(")
    fin = codigo.index("\n  }\n", inicio)
    return codigo[inicio:fin]


def test_el_panel_solo_crea_al_confirmar_y_todo_lo_demas_cancela():
    c = leer(ADMIN / "components" / "AdminMissionControlShell.tsx")
    # Un único sitio llama a crear, y es «Crear».
    assert c.count("onCreateNodeAt(") == 1
    assert "onCreateNodeAt(" in _funcion(c, "confirmPendingCreateNode")
    assert "onCreateNodeAt" not in _funcion(c, "requestCreateNodeAt")
    ventanita = c[c.index('className={`saga-map-create-mini'):c.index("{localNotice ?")]
    # X y «Descartar» dentro; el velo de fuera, justo antes.
    assert ventanita.count("onClick={cancelPendingCreateNode}") == 2
    velo = c[c.index('className="saga-map-create-scrim"'):c.index('className={`saga-map-create-mini')]
    assert "onClick={cancelPendingCreateNode}" in velo
    assert "disabled={!pendingCreateLocation.tipo}" in ventanita
    # Escape cierra la ventanita (sin crear) o el selector de tipo.
    escape = c[c.index("const cerrarVentanitaRef"):c.index("}, [hayVentanitaDeNodo])")]
    assert "cancelPendingCreateNode()" in escape and "'Escape'" in escape


def test_el_selector_de_tipo_se_puede_cerrar():
    shell = leer(ADMIN / "components" / "AdminMissionControlShell.tsx")
    assert "onClose={cerrarSelectorDeTipo}" in shell
    panel = leer(ADMIN / "components" / "NodePhysicalTypePanel.tsx")
    assert 'aria-label="Cerrar selector de tipo"' in panel
    # Los botones del selector y la ventanita aplican el tipo por el mismo camino.
    assert len(re.findall(r"onApplyLocal\(etapaConTipo\(stage, 'llegada'\)\)", panel)) == 1
    assert "export function etapaConTipo(" in panel
