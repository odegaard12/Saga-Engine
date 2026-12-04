# -*- coding: utf-8 -*-
"""03/12: las acciones críticas del panel con cobertura mínima, lado del panel (tests/js/criticos_03_12.cjs, los .ts tal cual).

- quitar la clave / dar la salida: UNA petición de menos de PRESUPUESTO_PETICION_B, con `op_id`, sin releer la vista general;
- la respuesta perdida a mitad se reintenta con el mismo `op_id` y el servidor no repite;
- sin red queda «sin red, se reintentará» sin gastar peticiones y sale sola al volver; también tras cerrar y reabrir;
- una ráfaga de 40 acciones con una red que pierde peticiones y respuestas acaba con cada una aplicada UNA vez;
- el botón dice «enviado», «confirmado» o «sin red, se reintentará», y avisa si la clave la fija el entorno.
Sin Node o sin frontend/node_modules, se salta.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parents[1]
PRESUPUESTO_PETICION_B = 200


@pytest.fixture(scope="module")
def datos():
    node = shutil.which("node")
    if not node:
        pytest.skip("sin node")
    if not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("frontend/node_modules sin instalar")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "criticos_03_12.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-3000:]
    return json.loads(p.stdout)


def test_quitar_la_clave_es_una_peticion_pequena_sin_releer_nada(datos):
    r = datos["feliz"]
    assert r["estado"] == "hecha" and r["clave"] is False
    assert r["peticiones"] == 1 and r["url"] == "/api/admin/accion-de-mision" and r["conOpId"] is True
    assert r["bytes"] <= PRESUPUESTO_PETICION_B, r["bytes"]
    assert r["cola"] == 0 and r["eventos"] == ["enviando:quitar_clave", "hecha:quitar_clave"]
    # No se reenvía tras un cambio de servidor (podría quitar una clave nueva).
    assert r["confirmadas"] == 0


def test_corte_a_mitad_se_reintenta_sin_duplicar(datos):
    r = datos["perdida"]
    assert r["estado"] == "hecha" and r["repetida"] is True
    assert r["peticiones"] == 2 and r["ids"] == 1 and r["aplicaciones"] == [1]


def test_sin_red_espera_y_sale_sola_al_volver(datos):
    r = datos["sinRed"]
    assert r["antes"] == {"estado": "pendiente", "motivo": "sin_red", "peticiones": 0, "cola": 1}
    assert r["despues"]["peticiones"] == 1 and r["despues"]["clave"] is False and r["despues"]["cola"] == 0
    assert r["despues"]["eventos"][-1] == "hecha:quitar_clave"


def test_cerrar_y_reabrir_sin_red_no_pierde_la_accion(datos):
    assert datos["recarga"] == {"peticiones": 1, "clave": False, "cola": 0}


def test_rafaga_con_2g_que_pierde_cada_accion_una_sola_vez(datos):
    r = datos["rafaga"]
    assert r["cola"] == 0 and r["aplicadas"] == r["acciones"] and r["duplicadas"] == 0
    assert r["nivel"] == r["avances"] and r["segundos"] == r["segundosPedidos"]
    assert r["maxBytes"] <= PRESUPUESTO_PETICION_B


def test_el_boton_dice_en_que_esta(datos):
    b = datos["boton"]
    assert b["puerta"] == {"clave": 2, "salida": "2026-12-03T10:00:00+01:00", "codigo": ""}
    assert b["vacia"] == {"clave": 0, "salida": "", "codigo": ""}
    assert b["de"] == "1|x|"
    assert b["etiqueta"] == "Abrir la entrada a todos (quitar la clave)"
    assert b["enviando"] == "enviando" and b["rechazada"] == "rechazada"
    assert "se reintentará solo" in b["sinRed"]
    assert b["confirmado"].startswith("Confirmado a las") and "vuelve a pedirla" in b["confirmado"]


def test_el_panel_ya_no_relee_la_vista_general_al_quitar_la_clave():
    app = (RAIZ / "frontend" / "src" / "admin" / "AdminApp.tsx").read_text(encoding="utf-8")
    ajustes = (RAIZ / "frontend" / "src" / "admin" / "components" / "SettingsPanel.tsx").read_text(encoding="utf-8")
    listos = (RAIZ / "frontend" / "src" / "admin" / "components" / "ListosParaSalirPanel.tsx").read_text(encoding="utf-8")
    assert "clearMissionPassword" not in app and "Quitar contraseña" not in ajustes
    assert "<AccionesDeMision" in ajustes and "<AccionesDeMision" in listos
