# -*- coding: utf-8 -*-
"""Crear un nodo desde el panel (05/12, y 28/12 «¿Qué va aquí?»).

El tipo se elige una sola vez, en una ventanita junto al punto del mapa: tocar un tipo crea el nodo; «Cancelar», Escape o
pulsar fuera la cierran sin dejar rastro. La misma ventanita sirve para «Añadir nodo» y para cambiarle el tipo a uno.

Comportamiento: tests/js/crear_nodo_en_mapa.cjs (nodoPorCrear.ts y tipoDeNodo.ts tal cual). Cableado: código del panel.
"""
import json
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


def test_sin_ventanita_abierta_no_se_crea_nada(js):
    assert js["sinAbrir"] == {"creo": False, "lista": []}


def test_tocar_un_tipo_crea_uno_y_solo_uno(js):
    assert js["enElMapa"] == {"creo": True, "lista": [{"lat": 42.6, "lon": -3.7, "tipo": "llegada"}]}
    assert js["sinSitio"] == {"creo": True, "lista": [{"tipo": "minijuego"}]}  # nace en el centro de la ruta
    assert js["tipos"] == ["llegada", "minijuego", "coleccionable", "qr"]


def test_cambiar_de_tipo_no_pisa_lo_escrito(js):
    for caso in ("propioAColeccionable", "propioALlegada"):
        assert (js[caso]["titulo"], js[caso]["texto"]) == ("La fuente", "Mira detrás."), caso
    # Lo que puso el panel solo («Nuevo nodo 4», el texto de relleno) sí se cambia por lo del tipo nuevo.
    assert js["nuevoAColeccionable"]["titulo"] == "Objeto coleccionable"
    assert js["llegadaYLuegoColeccionable"]["texto"].startswith("Un objeto coleccionable")


def _funcion(codigo: str, nombre: str) -> str:
    inicio = codigo.index(f"  function {nombre}(")
    fin = codigo.index("\n  }\n", inicio)
    return codigo[inicio:fin]


def test_el_panel_solo_crea_al_elegir_el_tipo_y_todo_lo_demas_cancela():
    c = leer(ADMIN / "components" / "AdminMissionControlShell.tsx")
    # Un único sitio llama a crear, y es el de elegir el tipo.
    assert c.count("onCreateNodeAt(") == 1
    assert "onCreateNodeAt(" in _funcion(c, "confirmPendingCreateNode")
    assert "onCreateNodeAt" not in _funcion(c, "requestCreateNodeAt")
    assert c.count("<VentanitaDeTipo") == 1
    # Escape cierra la ventanita, también cuando es la de cambiar el tipo.
    escape = c[c.index("const cerrarVentanitaRef"):c.index("}, [hayVentanitaDeNodo])")]
    assert "cancelPendingCreateNode()" in escape and "'Escape'" in escape


def test_la_ventanita_se_cancela_por_dentro_y_por_fuera_y_se_anuncia():
    v = leer(ADMIN / "components" / "VentanitaDeTipo.tsx")
    assert v.count("onClick={onCancelar}") == 2  # el velo y «Cancelar»
    assert 'role="dialog"' in v and 'aria-modal="true"' in v and "autoFocus" in v
    assert "onPulsar={() => onElegir(t.id)}" in v


def test_anadir_nodo_desde_el_campo_tambien_pregunta_que_es():
    app = leer(ADMIN / "AdminApp.tsx")
    assert "setPedirNodoAlAbrir(true)" in app and "pedirNodoAlAbrir={pedirNodoAlAbrir}" in app
    assert "createLocalNodeAt()" not in app
