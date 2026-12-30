# -*- coding: utf-8 -*-
"""Panel «¿Listo para salir?»: el móvil y las cuentas del panel, con los módulos TS tal cual (tests/js/listos_panel.cjs).

Móvil (parteDePreparacion.ts + missionPack.ts):
- sin red el parte se encola y no sale ninguna petición ni se pide Background Sync (no despierta la radio);
- igual otra vez: no se manda; cambia antes de 3 min: espera, sin duplicar en la cola; pasada la espera sale solo y
  sustituye al que esperaba;
- no enciende «pendientes» del jugador;
- al volver la red sube una vez, con la hora en que se midió.
Panel (admin/lib/listos.ts): verde, ámbar, gris, «¿?», un 100 % viejo nunca verde, misión cambiada en ámbar, versión vieja,
las diferencias sólo tocan lo que cambió y «lo he visto» cuenta.

Sin Node o sin frontend/node_modules, se salta.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
ARNES = RAIZ / "tests" / "js" / "listos_panel.cjs"


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node:
        pytest.skip("no hay Node")
    if not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("frontend/node_modules sin instalar")
    proceso = subprocess.run(
        [node, str(ARNES)], capture_output=True, text=True, encoding="utf-8", timeout=240, cwd=str(RAIZ)
    )
    assert proceso.returncode == 0, proceso.stderr[-3000:]
    datos = json.loads(proceso.stdout)
    errores = {k: v["__error"] for k, v in datos.items() if isinstance(v, dict) and "__error" in v}
    assert not errores, errores
    return datos


def test_sin_red_se_encola_sin_despertar_nada(js):
    m = js["elMovil"]
    assert m["primera"] == "ya"
    assert m["peticionesSinRed"] == []
    assert m["registrosDeFondo"] == 0


def test_no_se_duplica_ni_se_reenvia_si_no_cambia(js):
    m = js["elMovil"]
    assert m["igual"] == "nada"
    assert m["pronto"] == "esperar"
    assert m["enCola"] == [1, 1, 1]
    # Pasada la espera salió solo, con el cambio, y sustituyó al que esperaba.
    assert m["pcAntes"] is None and m["pcDespues"] == 1 and m["sustituido"] is True
    assert m["pendientesDelJugador"] == 0


def test_al_volver_la_red_sale_una_vez_con_su_hora(js):
    m = js["elMovil"]
    assert m["subida"] == {"synced": 1, "failed": 0}
    assert m["subidos"] == 1
    assert m["horaOriginal"] is True and m["horaMedidaAntesDeSubir"] is True
    assert m["segundaSubida"] == 0


def test_el_parte_es_pequeno(js):
    m = js["elMovil"]
    assert m["bytesParte"] <= 220, m["bytesParte"]
    assert m["claves"] <= 24  # el servidor guarda hasta 32 claves por evento


def test_al_abrir_la_app_un_parte_de_mas_de_3_h_se_reenvia_aunque_no_cambie(js):
    r = js["refresco"]
    assert r["primera"] == "ya"
    assert (r["alAbrirEnseguida"], r["alAbrirA2h"]) == ("nada", "nada")
    assert r["sinAbrirA3h"] == "nada"  # sin abrir la app no se refresca nada
    assert r["alAbrirA3h"] == "ya" and r["horaNueva"] is True
    assert r["enCola"] == 1 and r["enColaAlFinal"] == 1  # sustituye, no duplica
    # Volver a primer plano cuenta como abrir: la medida programada lo reencola sola.
    assert r["oyentes"] == 1 and r["alVolverAPrimerPlano"] is True
    # Por la misma cola, sin red y sin despertar nada.
    assert r["peticiones"] == 0 and r["registrosDeFondo"] == 0
    # Igual y sin refresco nunca sale; con cambios, el límite de 3 min de siempre.
    assert r["puro"] == ["nada", "ya", "nada", "esperar"]


def test_colores_del_panel(js):
    a = js["elPanel"]["antes"]
    assert (a["a"]["contacto"], a["a"]["clase"]) == ("verde", "listo")
    assert (a["m"]["contacto"], a["m"]["clase"]) == ("ambar", "listo")
    assert (a["n"]["contacto"], a["n"]["grises"], a["n"]["clase"]) == ("gris", True, "sin_noticias")
    assert (a["u"]["contacto"], a["u"]["descarga"]) == ("nunca", None)
    assert a["x"]["clase"] == "problema" and a["x"]["descarga"] == 73  # mapa al 64 %, con el peso de la barra del móvil (antes el mínimo)
    assert a["i"]["version"] is True and a["i"]["clase"] == "problema"
    assert js["elPanel"]["cuenta"] == {"listos": 3, "sinNoticias": 2, "problemas": 2}


def test_un_parte_viejo_no_sale_verde(js):
    v = js["elPanel"]["viejo"]
    assert v["contacto"] == "verde" and v["grises"] is True and v["clase"] != "listo"


def test_cambiar_la_mision_pone_ambar(js):
    assert js["elPanel"]["misionCambiada"]["mision"] is True
    assert js["elPanel"]["misionCambiada"]["clase"] == "problema"


def test_las_diferencias_solo_tocan_lo_que_cambio(js):
    p = js["elPanel"]
    assert p["bCambiado"]["problemas"] == ["dar permiso de ubicación."]
    assert p["aSinTocar"] == "igual"
    assert p["peticion"] == {"since": 1800000060000, "h": "h1", "mr": "R1"}


def test_lo_he_visto_cuenta_aunque_no_haya_noticias(js):
    n = js["elPanel"]["nVista"]
    assert n["contacto"] == "gris" and n["clase"] == "listo" and n["problemas"] == []


def test_un_parte_mas_nuevo_que_el_visto_a_mano_manda(js):
    # 4/12: antes «Lo he visto en su móvil» tapaba 6 h lo que dijera después el móvil (versión vieja, misión cambiada).
    n = js["elPanel"]["nVistaYParteNuevo"]
    assert n["clase"] == "problema" and n["version"] is True, n


def test_cambiar_la_mision_despues_de_verlo_lo_quita_de_listos(js):
    n = js["elPanel"]["nVistaYOtraMision"]
    assert n["clase"] == "sin_noticias" and n["mision"] is True, n
