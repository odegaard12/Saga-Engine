"""30/12: segunda revisión antes de la 6.15.0. Cada prueba, un fallo que se podía dar en la ruta."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from backend.app.runtime import mision, mochila
from backend.app.runtime.core_engine import read_stage_reward

RAIZ = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node:
        pytest.skip("hace falta node")
    r = subprocess.run([node, str(RAIZ / "tests/js/revision_30_12.cjs")], capture_output=True, text=True, encoding="utf-8", timeout=120)
    datos = json.loads(r.stdout)
    assert "__error" not in datos, datos["__error"]
    return datos


def test_el_objeto_del_mapa_entra_igual_con_el_codigo_de_respaldo(d):
    assert d["recogido"] == {"ok": True, "mochila": [["llave", 1, "Abre la caja."]], "mostrados": 1}
    assert d["respaldo"] == d["recogido"], "sin él, el nodo que lo pide no se abre"


def test_otra_ruta_es_otro_mapa_y_manda_la_configuracion_mas_nueva(d):
    assert d["firma"] == [True, False]
    assert d["config"] == [2, 2], "la descarga de fondo traía la hora de salida de su principio"


def test_los_mensajes_de_los_objetos_no_se_pisan_ni_se_cortan(d):
    assert d["mensajes"] == "Cifra: 4\n\nCifra: 7"
    assert d["largo"] == 900
    assert d["relleno"] == ""


def test_panel_puntos_rotos_y_descartes(d):
    assert 1.0 < d["km"] < 1.2, "un punto sin coordenadas dejaba el total en blanco"
    assert d["descarte"] == ["descartada", 1, 0]


def test_el_servidor_no_manda_el_texto_que_puso_la_app_sola():
    def premio(mensaje):
        return read_stage_reward({"config": {"reward_item_id": "x", "reward_message": mensaje}})["message"]

    assert premio("¡Has recibido un objeto!") == "" and premio("¡Has recibido: Placa base!") == ""
    assert premio("¡Has recibido la llave! Guárdala.") == "¡Has recibido la llave! Guárdala."
    assert len(premio("a" * 2000)) == 1000
    recoger = {"id": "1", "config": {"is_map_collectible": True}, "physical_item_id": "x"}
    assert mision.mensaje_al_recoger({**recoger, "content": "Misión: Recoge Llave en esta ubicación real."}) == ""
    assert mision.mensaje_al_recoger({**recoger, "content": "Abre la caja."}) == "Abre la caja."


def test_el_mensaje_llega_a_la_mochila_de_otro_movil():
    evento = {
        "type": "inventory_item_collected", "status": "synced", "created_at": "2026-01-01T10:00:00Z",
        "payload": {"inventory_item_id": "llave", "inventory_label": "Llave", "inventory_message": "Abre la caja.",
                    "inventory_action": "collected", "inventory_quantity": 1, "grant_id": "reward:1"},
    }
    for copia in ({}, {"items": [{"item_id": "llave", "label": "Llave", "state": "collected", "quantity": 1}]}):
        assert mochila.mochila_para_el_movil(copia, [evento])["items"][0]["message"] == "Abre la caja."


def test_el_repaso_de_zooms_se_apunta_antes_de_esconder_el_mapa():
    """Un móvil lento agotaba el tope sin apuntarlo y repetía el repaso, con el mapa oculto, en cada apertura."""
    mapa = (RAIZ / "frontend" / "src" / "player" / "components" / "MapSurfaceGL.tsx").read_text(encoding="utf-8")
    apunta = mapa.index("localStorage.setItem(CLAVE_ZOOMS_CALENTADOS")
    assert mapa.count("localStorage.setItem(CLAVE_ZOOMS_CALENTADOS") == 1
    assert apunta < mapa.index("lienzo.style.opacity = '0'")
