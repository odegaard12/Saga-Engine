# -*- coding: utf-8 -*-
"""29/12: lo que salió al meter misiones de verdad en el motor y jugarlas.

- Una hoja de estilos perdida dejaba el juego en blanco.
- El «Texto explicativo del nodo» y el mensaje del regalo no los leía nadie.
- El trazado del nodo siguiente señalaba el sitio que hay que buscar en un mapa mudo.
- Al cambiar de misión, un móvil abierto seguía con los nodos de antes; y en el panel, la pista de un nodo importado no se
  podía cambiar y guardar un ajuste devolvía a su valor viejo lo que otro panel acababa de cambiar.

La parte del móvil y del panel, en tests/js/motor_29_12.cjs. Datos inventados: las misiones de verdad no van al repositorio.
"""
import json
import os
import shutil
import subprocess
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")

import pytest  # noqa: E402

from backend.app.runtime.core_engine import normalize_stage  # noqa: E402
from backend.app.runtime.game_registry import GAMES, GAMES_BY_ID  # noqa: E402
from backend.app.runtime.mision import historia_del_nodo, project_stage_for_player, recortar_tras_mapa_mudo, validate_stages  # noqa: E402
from backend.app.runtime.mochila import sanear_mochila  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
DE_SERIE = GAMES[0]["content"]

#: (historia, texto del nodo) → lo que se lee al llegar.
TEXTOS = [
    (["", ""], ""),
    (["La historia.", DE_SERIE], "La historia."),
    (["", DE_SERIE.upper() + "  "], ""),
    (["", "Busca la piedra."], "Busca la piedra."),
    (["La historia.", "Busca la piedra."], "La historia.\n\nBusca la piedra."),
    (["La historia. Busca la piedra.", "Busca la piedra."], "La historia. Busca la piedra."),
    (["", "PUT NODE TEXT HERE"], ""),
]
GRUPO = ["semaforo_brazos", "dudo_contrabando", "codigo_partido", "relevo_encadenado", "rumbo_compartido", "cerradura_tres_llaves"]


@pytest.fixture(scope="module")
def d():
    node = shutil.which("node")
    if not node or not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("sin node o sin frontend/node_modules")
    entrada = json.dumps({"textos": [t for t, _ in TEXTOS], "grupo": GRUPO})
    p = subprocess.run([node, str(RAIZ / "tests" / "js" / "motor_29_12.cjs"), entrada], capture_output=True, text=True,
                       encoding="utf-8", timeout=120, cwd=str(RAIZ))
    assert p.returncode == 0, p.stderr[-3000:]
    return json.loads(p.stdout)


def test_una_hoja_de_estilos_perdida_se_vuelve_a_pedir(d):
    h = d["hoja"]
    assert h["oye"] == "vite:preloadError"
    assert h["r"] == ["/assets/eco-abc.css", ""] and h["parado"] == [True, False], "un .js perdido sigue su camino"
    assert h["hojas"] == ["/assets/eco-abc.css"] * 2 and h["fuera"] is True
    assert h["esperas"][0] < 1000 < h["esperas"][1], "la primera, enseguida; si sigue sin red, más despacio"


def test_el_texto_al_llegar_es_el_mismo_en_el_panel_y_en_el_movil(d):
    for ((historia, texto), sale), panel in zip(TEXTOS, d["textos"]):
        assert historia_del_nodo(historia, texto) == sale == panel, (historia, texto)


def _nodo(i, juego="logic_circuit", config=None, **extra):
    familia = GAMES_BY_ID[juego]["family"]
    cfg = {"game_id": juego, "success_code": f"CLAVE-{i}", **(config or {})}
    return {"id": i, "title": f"N{i}", "type": familia, "lat": 40 + i / 1000, "lon": -3.0, "radius": 25, "config": cfg,
            "minigame": {"type": familia, "config": dict(cfg)}, **extra}


def _para_el_movil(nodo):
    return project_stage_for_player(normalize_stage(nodo), include_runtime=True)


def test_lo_escrito_en_el_nodo_le_llega_al_jugador():
    v = _para_el_movil(_nodo(1, content="Busca la piedra.", intro_body="La historia."))
    assert v["intro_body"] == "La historia.\n\nBusca la piedra." and v["content"] == ""
    # El texto de serie del juego no es historia: el juego se abre directamente, como siempre.
    assert not _para_el_movil(_nodo(1, content=GAMES_BY_ID["logic_circuit"]["content"])).get("intro_body")
    # En un coleccionable la otra casilla es «Mensaje al recoger», y va aparte.
    regalo = _nodo(1, config={"is_map_collectible": True}, content="Es muy vieja.", intro_body="Algo brilla.")
    v = _para_el_movil(regalo)
    assert v["kind"] == "coleccionable" and (v["intro_body"], v["content"]) == ("Algo brilla.", "Es muy vieja.")


def test_el_trazado_no_senala_el_sitio_de_un_mapa_mudo():
    def nodo(kind, lat, trazado):
        return {"kind": kind, "lat": lat, "lon": -3.0, "radius": 200, "route_track": trazado, "route_via": []}

    # El tramo siguiente sale del sitio secreto (40.001), a unos 110 m del centro del círculo que ve el jugador (40.0).
    tramo = [[40.001, -3.0], [40.0015, -3.0], [40.003, -3.0], [40.004, -3.0]]
    mudo, siguiente = recortar_tras_mapa_mudo([nodo("mapa_mudo", 40.0, [[39.99, -3.0]]), nodo("minijuego", 40.004, list(tramo))])
    assert siguiente["route_track"] == tramo[2:]
    assert mudo["route_track"] == [[39.99, -3.0]], "su propio tramo no se toca"
    # Hecho ya el mapa mudo sale como punto de control, y el trazado vuelve entero.
    assert recortar_tras_mapa_mudo([nodo("checkpoint", 40.0, []), nodo("minijuego", 40.004, list(tramo))])[1]["route_track"] == tramo


def test_el_mensaje_del_regalo_se_lee_y_queda_en_la_mochila(d):
    assert d["conMensaje"] == {"objetos": [{"label": "Llave", "message": "La cifra es 7."}], "guardado": "La cifra es 7."}
    assert d["sinMensaje"] == {"objetos": [], "guardado": None}
    objeto = {"item_id": "llave", "label": "Llave", "quantity": 1, "state": "collected", "message": "x" * 220}
    assert sanear_mochila({"user": "A", "items": [objeto]})["items"][0]["message"] == "x" * 220


def test_con_la_mision_cambiada_quien_empieza_de_cero_baja_la_nueva(d):
    assert d["aMedias"] == ["vieja", False], "a media ruta y con poca cobertura no se baja nada"
    assert d["sinEmpezar"] == d["reiniciado"] == ["nueva", True]


def test_la_pista_de_un_nodo_importado_se_puede_cambiar(d):
    mensajes, entrada = d["pista"]["con"]
    assert mensajes == {"hint": "nueva", "gps_unavailable": "sin", "locked": "no", "otro": 1}
    assert entrada == {"mode": "free", "require_proximity": False}
    assert d["pista"]["sin"] == [False, False, "nueva"], "a los nodos hechos en el panel no se les añade nada"


def test_reiniciar_se_lleva_el_cofre_y_los_juegos_de_grupo(d):
    # Los de los demás jugadores del mismo móvil y los ajustes se quedan.
    assert d["reinicio"] == ["saga-cofre:ANA2:4", "saga-grupo:semaforo_brazos:LUZ:2", "saga-tema-jugador"]


def test_los_ids_de_un_archivo_hecho_a_mano():
    def fallos(*ids):
        nodos = [{"id": i, "title": f"N{n}", "type": "signal_hunt", "lat": 40.0, "lon": -3.0, "radius": 30} for n, i in enumerate(ids)]
        return [e["index"] for e in validate_stages(nodos) if e["field"] == "id"]

    assert fallos(1, 2, "tres") == []
    assert fallos(3, "3") == [1], "para el progreso y los códigos es el mismo nodo"
    assert fallos(1, [2], {"a": 1}, True) == [1, 2, 3], "una lista tiraba el guardado entero con un error 500"


def test_guardar_ajustes_manda_solo_lo_tocado(d):
    a = d["ajustes"]
    assert a["uno"] == {"site_name": "B"} and a["nada"] == {} and sorted(a["mapaYClave"]) == ["map_center", "mission_pass"]


def test_los_juegos_de_grupo_dicen_como_se_juegan(d):
    claves = [clave for _, clave, _ in d["guia"]]
    assert len(set(claves)) == len(GRUPO) and "matriz" not in claves
    assert all(texto["es"] and texto["gl"] and texto["es"] != texto["gl"] for _, _, texto in d["guia"])
