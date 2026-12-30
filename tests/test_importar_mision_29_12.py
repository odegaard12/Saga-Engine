# -*- coding: utf-8 -*-
"""29/12: «Importar misión», en Ajustes junto a «Copia de respaldo».

Pone los nodos y la historia de un archivo {"format": "saga-mision", "config", "stages"} preparado fuera. Ensayo antes de guardar,
confirmación, copia de respaldo y huella; sólo siete ajustes; jugadores, equipos y claves no se tocan. El flujo se prueba en
tests/js/importar_mision.cjs y aquí lo que guarda el servidor. La misión es inventada: las de verdad no van al repositorio.
"""
import json
import os
import re
import shutil
import subprocess
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

import main  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
ADMIN = RAIZ / "frontend" / "src" / "admin"
FOTO = (
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)


# --- El flujo, en el panel ---------------------------------------------------------------------------------------------


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "importar_mision.cjs")], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-3000:]
    datos = json.loads(p.stdout)
    assert "__error" not in datos, datos["__error"]
    return datos


def test_ensayo_copia_nodos_y_ajustes_en_ese_orden_y_con_la_huella(d):
    b = d["buena"]
    assert b["pedidas"] == ["stages", "save:ensayo", "copia", "save", "stages", "save-config"]
    assert b["ensayo"] == [True, "r1", 3]
    assert b["guardar"] == [None, "r1", d["enviada"]], "los nodos, tal cual, y con la huella que se leyó"
    assert b["igual"] and b["nodosDeAhora"] == 2 and b["r"] == {"ok": True, "distinto": [], "sinComprobar": False}


def test_solo_entran_los_siete_ajustes(d):
    c = d["buena"]["config"]
    assert c["site_name"] == "Inventada" and c["ui_lang"] == "gl" and c["map_center"] == [40.1, -3.1] and c["map_zoom"] == 14
    assert c["prologue_title"] == "Empieza" and c["prologue_subtitle"] == "aquí" and c["prologue_body"] == "Una historia."
    # Lo demás del archivo (jugadores, clave, portada) ni se manda.
    assert c["players"] == ["A"] and c["login_title"] == "Portada" and "mission_pass" not in c


def test_un_archivo_que_no_vale_dice_por_que(d):
    m = d["malos"]
    assert "cortado" in m["noJson"]
    assert m["otro"] == m["lista"] == "Este archivo no es una misión de SAGA."
    assert "ningún nodo" in m["sinNodos"] and "nodo 2" in m["sinId"] and "latitud" in m["centro"]


def test_la_copia_de_respaldo_vale_para_volver_atras(d):
    c = d["copia"]
    assert len(c["stages"]) == 2 and "players" not in c["config"]
    assert c["config"]["prologue_body"] == "", "sin prólogo en el archivo, no se queda el de la misión anterior"
    assert len(c["faltan"]) == 4


def test_los_errores_salen_en_castellano_con_su_nodo_y_no_se_guarda(d):
    e = d["conErrores"]
    assert e["errores"][0] == {"nodo": "Nodo 2 · Nodo 2", "texto": "la pregunta final necesita al menos 2 respuestas"}
    assert e["errores"][1]["texto"] == "raro: something new", "lo que no se sabe traducir, con su campo"
    assert e["pedidas"] == ["stages", "save:ensayo"]
    assert "ensayo" in d["sinEnsayo"]


def test_sin_copia_o_con_otra_persona_guardando_no_cambia_nada(d):
    for caso in ("sinCopia", "conflicto", "cortadaSinGuardar", "pisadaSinGuardar"):
        r = d[caso]
        assert r["puestos"] == 2 and r["nombre"] == "Vieja", caso
        assert r["r"]["ok"] is False and r["r"]["mensaje"].startswith("No se ha cambiado nada."), caso


def test_un_corte_a_mitad_no_deja_media_mision(d):
    # Se perdió la respuesta, pero los nodos sí llegaron: sigue con la historia.
    for caso in ("cortadaGuardada", "pisadaGuardada"):
        assert d[caso] == {"r": d["buena"]["r"], "puestos": 3, "nombre": "Inventada"}, caso
    # Fallan los ajustes: lo dice y se reintenta sólo eso, sin otra copia ni otros nodos (los relee para decir en qué han quedado).
    m = d["aMedias"]
    assert m["r"]["ok"] is False and m["r"]["aMedias"] is True and m["puestos"] == 3
    assert m["reintento"] == ["stages", "save-config"] and m["otra"]["ok"] is True and m["nombre"] == "Inventada"


def test_compara_lo_guardado_con_el_archivo(d):
    assert d["fotoRecodificada"]["distinto"] == [], "el servidor quita los metadatos de las fotos: no es una diferencia"
    assert d["fotoPerdida"]["distinto"] == ["nodo 2 (los ajustes del juego)"]
    assert d["trazadoPerdido"]["distinto"] == ["nodo 1 (el trazado)", "nodo 3 (la pegatina QR)"]
    # Puesta pero sin poder releerla no es «ha quedado distinta».
    assert d["sinReleer"] == {"ok": True, "distinto": [], "sinComprobar": True}


def test_cuenta_lo_que_trae(d):
    c = d["cuenta"]
    assert (c["nodos"], c["regalos"], c["qr"], c["fotos"]) == (3, 2, 1, 1) and 0.3 < c["km"] < 0.4
    assert c["desconocidos"] == [] and d["desconocidos"] == ["2. Nodo 2: juego_inventado"]


def test_reiniciar_a_todos_no_deja_reinicios_para_despues(d):
    r = d["reinicio"]
    assert r["vanBien"] == [] and r["pasos"] == [0, 1, 2, 3]
    # B lo rechaza el servidor (y se sigue); con C se corta la red: ni se intenta con D, y nada queda esperando en la cola.
    assert r["faltan"] == ["B", "C", "D"] and r["pedidos"] == ["A", "B", "C"]
    assert r["enCola"] == 0, "saldría solo al volver la cobertura, con la ruta empezada"
    assert r["alRepetir"] == []


# --- Lo que guarda el servidor -----------------------------------------------------------------------------------------


def _nodo(i, juego, config=None, **extra):
    familia = "circuit_matrix" if juego == "place_mosaic" else "signal_hunt"
    config = {
        "game_id": juego,
        "objective": "prueba",
        "success_code": f"CLAVE-{i}",
        "reward_item_id": f"regalo_{i}",
        "reward_item_label": f"Regalo {i}",
        "reward_item_quantity": 1,
        "reward_message": f"Sirve en el nodo {i + 1}.",
        **(config or {}),
    }
    return {
        "id": i,
        "title": f"Nodo {i}",
        "content": f"Texto del nodo {i}",
        "type": familia,
        "lat": 40 + i / 100,
        "lon": -3.0,
        "radius": 25,
        "config": config,
        "messages": {"hint": "Pista", "gps_unavailable": "Sin GPS", "locked": "Cerrado"},
        "route_track": [list(punto) for punto in ((40 + (i - 1) / 100, -3.0), (40 + i / 100, -3.0))],
        "route_via": [],
        # Como en los archivos de verdad: la foto va sólo en `config`, no en `minigame.config`.
        "minigame": {"type": familia, "config": {k: v for k, v in config.items() if k != "image_data_url"}},
        **extra,
    }


def _mision():
    mosaico = {
        "image_data_url": FOTO, "image_alt": "Una foto", "grid_size": 3, "grid_cols": 3, "grid_rows": 3, "preview_ms": 5000, "max_moves": 60,
        "require_final_question": True, "final_question": "¿Qué se ve?", "final_choices": ["Un puente", "Una torre"], "final_correct_index": 1,
    }
    qr = {"payload": "saga:prueba:llave", "label": "Llave", "kind": "collectible", "item_id": "llave"}
    return [
        _nodo(1, "simple_checkpoint"),
        _nodo(2, "place_mosaic", mosaico),
        _nodo(3, "qr_collectible", {"qr_payload": qr["payload"]}, qr_payload=qr["payload"], physical_qr=qr, physical_item_id="llave",
              physical_item_label="Llave", physical_item_quantity=1, physical_node_kind="collectible", physical_item_kind="collectible"),
    ]


@pytest.fixture
def panel(monkeypatch):
    monkeypatch.setattr(main, "admin_password_change_required", lambda: False)
    main.clear_admin_sessions()
    c = TestClient(main.app)
    c.cookies.set(main.ADMIN_SESSION_COOKIE, main.create_admin_session())
    fichas = [{"id": "J0", "display_name": "Jugador 0", "mode": "player"}, {"id": "J1", "display_name": "Jugador 1", "mode": "player"}]
    assert _pide(c, "save-config", config={"site_name": "Vieja", "login_title": "Portada", "player_profiles": fichas})["status"] == "ok"
    assert _pide(c, "save", stages=[_nodo(1, "simple_checkpoint"), _nodo(2, "simple_checkpoint")])["status"] == "ok"
    return c


def _pide(c, ruta, **cuerpo):
    return c.post(f"/api/admin/{ruta}", json=cuerpo).json()


def test_el_servidor_conserva_trazado_regalos_qr_y_foto(panel):
    nueva = _mision()
    antes = _pide(panel, "stages")
    ensayo = _pide(panel, "save", stages=nueva, stages_revision=antes["stages_revision"], dry_run=True)
    assert ensayo["status"] == "ok" and ensayo["dry_run"] is True
    assert _pide(panel, "stages")["stages"] == antes["stages"], "el ensayo no guarda"

    assert _pide(panel, "save", stages=nueva, stages_revision=antes["stages_revision"])["status"] == "ok"
    guardada = _pide(panel, "stages")["stages"]
    assert guardada == nueva, "los nodos quedan tal cual: trazado, regalos, código QR y foto"

    # Con la huella de antes ya no se puede: así dos personas no se pisan.
    assert panel.post("/api/admin/save", json={"stages": nueva, "stages_revision": antes["stages_revision"]}).status_code == 409


def test_los_ajustes_de_la_mision_no_tocan_jugadores_ni_claves(panel):
    antes = _pide(panel, "export")["config"]
    config = {"site_name": "Inventada", "ui_lang": "gl", "prologue_title": "Empieza", "prologue_subtitle": "aquí",
              "prologue_body": "Una historia.", "map_center": [40.1, -3.1], "map_zoom": 14}
    assert _pide(panel, "save-config", config=config)["status"] == "ok"
    despues = _pide(panel, "export")["config"]
    assert {k: despues[k] for k in config} == config
    cambiado = {k for k in {*antes, *despues} if antes.get(k) != despues.get(k)}
    assert cambiado <= set(config), f"ha cambiado algo más: {cambiado - set(config)}"
    assert [p["id"] for p in despues["player_profiles"]] == ["J0", "J1"] and despues["login_title"] == "Portada"


def test_la_foto_del_mosaico_y_el_regalo_llegan_al_movil(panel):
    assert _pide(panel, "save", stages=_mision())["status"] == "ok"
    assert _pide(panel, "profile-action", profile_id="J0", action="reset_profile")["status"] == "ok"
    assert _pide(panel, "profile-action", profile_id="J0", action="level_next")["status"] == "ok"
    juego = panel.get("/api/game/J0").json()
    assert juego["level"] == 1 and juego["inventory_snapshot"], "el regalo del nodo 1 está en la mochila"
    foto = re.search(r"/media/nodo/2/[^\"]+", json.dumps(juego))
    assert foto, "el mosaico llega sin foto"
    r = panel.get(foto.group())
    assert r.status_code == 200 and r.headers["content-type"] == "image/png"


# --- Dónde está --------------------------------------------------------------------------------------------------------


def test_va_en_ajustes_junto_a_la_copia_de_respaldo():
    shell = (ADMIN / "components" / "AdminMissionControlShell.tsx").read_text(encoding="utf-8-sig")
    menu = shell[shell.index("titulo: 'Ajustes'"):shell.index("function pulsarEntrada")]
    copia, importar, novedades = (menu.index(x) for x in ("id: 'copia'", "panelEntrada('importar'", "id: 'novedades'"))
    assert copia < importar < novedades
    assert "bajarCopia={bajarCopia}" in shell and "sinGuardar={hasUnsavedWork}" in shell
    pantalla = (ADMIN / "components" / "ImportarMisionPanel.tsx").read_text(encoding="utf-8")
    assert "MOTIVO_CONGELADA" in pantalla and "<HojaDeConfirmacion" in pantalla
