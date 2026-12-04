# -*- coding: utf-8 -*-
"""Trampas que seguían abiertas tras la auditoría de juegos (4/12).

- Chispas, Dinamo y Faros: además del tiempo mínimo, el servidor rehace lo que dice la evidencia.
- Laberinto, Matriz, Mosaico y los de lógica: un móvil de ahora que no manda sus datos queda dudoso.
- Laberinto «uno nuevo cada partida»: la semilla es la del jugador + nº de partida, no la que él quiera.
- Pegatina QR · pista / · extra con pegatina: no se superan con el aviso «OK».
- Juegos retirados (Relevo, Audio, Caza de rumbo): su avance queda dudoso.
- Cofre: una llave cuyo dueño pasó el cofre sin ganarla ya no queda «pendiente» para siempre.
- Equipos: quien se quedó sin equipo juega solo (antes su grupo era toda la misión).
"""
import os
import tempfile

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-trampas-abiertas-"))

import pytest  # noqa: E402

from backend.app.runtime import cerradura, equipos, evidencia, minigames, mision, patrones_servidor  # noqa: E402


def _nodo(game_id, tipo="circuit_matrix", **cfg):
    return {"id": 40, "interaction": {"type": tipo, "config": {"game_id": game_id, **cfg}}}


def _motivos(hallazgos):
    return [h["reason"] for h in hallazgos]


# --- Chispas, Dinamo, Faros -------------------------------------------------------------------------------------


def test_chispas_revisa_aciertos_y_tiempo():
    nodo = _nodo("spark_radar", target_hits=12, spawn_interval_ms=700)
    assert _motivos(evidencia.verificar_evidencia(nodo, "ANA", {"v": 1, "aciertos": 12, "fallos": 1, "ms": 20000})) == []
    assert "evidence_rounds_mismatch" in _motivos(evidencia.verificar_evidencia(nodo, "ANA", {"v": 1, "aciertos": 3, "ms": 20000}))
    assert "evidence_too_fast" in _motivos(evidencia.verificar_evidencia(nodo, "ANA", {"v": 1, "aciertos": 12, "ms": 900}))
    assert "evidence_missing" in _motivos(evidencia.verificar_evidencia(nodo, "ANA", {"v": 1, "via": "juego"}))


def test_dinamo_revisa_fases_y_tiempo_en_zona():
    nodo = _nodo("shake_charge", "motion_challenge", dinamo_fases=3, dinamo_segundos=12)
    assert _motivos(evidencia.verificar_evidencia(nodo, "ANA", {"v": 1, "fases": 3, "en_zona_ms": 36500})) == []
    assert "evidence_too_fast" in _motivos(evidencia.verificar_evidencia(nodo, "ANA", {"v": 1, "fases": 3, "en_zona_ms": 4000}))
    assert "evidence_rounds_mismatch" in _motivos(evidencia.verificar_evidencia(nodo, "ANA", {"v": 1, "fases": 1, "en_zona_ms": 40000}))
    assert "evidence_missing" in _motivos(evidencia.verificar_evidencia(nodo, "ANA", {"v": 1}))


def test_faros_exige_todos_los_faros_del_nodo():
    nodo = _nodo("rumbo_doble", "bearing_hunt", faros=5)
    assert _motivos(evidencia.verificar_evidencia(nodo, "ANA", {"v": 1, "objetivos_ok": 5})) == []
    # Con un faro bastaba: se comparaba con `targets` (el rumbo doble viejo).
    assert "evidence_rounds_mismatch" in _motivos(evidencia.verificar_evidencia(nodo, "ANA", {"v": 1, "objetivos_ok": 1}))


# --- Datos que el móvil no manda --------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "nodo",
    [
        _nodo("tilt_maze"),
        _nodo("place_mosaic"),
        _nodo("logic_circuit", pattern_mode="random_each_game"),
        _nodo("mastermind"),
        _nodo("balanza"),
        _nodo("interrogatorio"),
    ],
)
def test_sin_los_datos_del_juego_queda_dudoso(nodo):
    h = evidencia.verificar_evidencia(nodo, "ANA", {"v": 1, "via": "juego", "fallos": 0, "ms": 90000}, penalty_ms=0)
    assert "evidence_missing" in _motivos(h), h


def test_codigo_de_respaldo_no_pide_datos_del_juego():
    assert evidencia.verificar_evidencia(_nodo("tilt_maze"), "ANA", {"v": 1}, manual=True) == []


# --- Laberinto al azar --------------------------------------------------------------------------------------------


def _laberinto_al_azar():
    return _nodo("tilt_maze", pattern_mode="random_each_game", maze_seed="saga-maze")


def _evidencia_honrada(nodo, semilla):
    config = minigames.normalize_minigame_config("circuit_matrix", {**nodo["interaction"]["config"]})
    lab = patrones_servidor.laberinto_de_config(config, semilla)
    pasos = patrones_servidor.pasos_minimos(lab) or 10
    return {"v": 1, "semilla": semilla, "meta": lab["meta"], "llaves": lab["llaves"], "pasos": pasos + 4, "ms": 600000}


def test_laberinto_al_azar_la_semilla_es_del_jugador_y_su_partida():
    nodo = _laberinto_al_azar()
    base = minigames.project_seeds_for_player(nodo["interaction"]["config"], 40, "ANA")["maze_seed"]
    assert base and base != minigames.project_seeds_for_player(nodo["interaction"]["config"], 40, "BEA")["maze_seed"]
    assert _motivos(evidencia.verificar_evidencia(nodo, "ANA", _evidencia_honrada(nodo, f"{base}-3"))) == []
    # Antes valía cualquier cosa que empezase por la semilla del organizador: el jugador elegía su laberinto.
    elegida = _evidencia_honrada(nodo, "saga-maze-facil")
    assert "evidence_rounds_mismatch" in _motivos(evidencia.verificar_evidencia(nodo, "ANA", elegida))
    # Ni la de otro jugador.
    otra = minigames.project_seeds_for_player(nodo["interaction"]["config"], 40, "BEA")["maze_seed"]
    assert "evidence_rounds_mismatch" in _motivos(evidencia.verificar_evidencia(nodo, "ANA", _evidencia_honrada(nodo, f"{otra}-0")))


# --- QR pista / extra ---------------------------------------------------------------------------------------------


@pytest.mark.parametrize("juego", ["clue_card", "bonus_cache"])
def test_pegatina_pista_y_extra_no_se_superan_con_ok(juego):
    nodo = {"id": 7, "type": "signal_hunt", "qr_payload": "SAGA_PISTA_7", "config": {"game_id": juego}}
    assert mision.kind_del_nodo(nodo) == "qr"
    assert not mision.stage_accepts_code(nodo, "OK")
    assert mision.stage_accepts_code(nodo, "SAGA_PISTA_7")
    # Sin pegatina configurada es un reto de señal normal: el «OK» sigue valiendo.
    sin = {"id": 8, "type": "signal_hunt", "config": {"game_id": juego}}
    assert mision.stage_accepts_code(sin, "OK")


# --- Juegos retirados ---------------------------------------------------------------------------------------------


@pytest.mark.parametrize(
    "nodo",
    [
        _nodo("team_relay", "signal_hunt"),
        _nodo("audio_challenge", "audio_challenge"),
        _nodo("bearing_hunt", "bearing_hunt"),
    ],
)
def test_juego_retirado_queda_dudoso(nodo):
    assert "juego_retirado" in _motivos(evidencia.verificar_evidencia(nodo, "ANA", {"v": 1}))
    assert "juego_retirado" in _motivos(evidencia.verificar_evidencia(nodo, "ANA", None))


# --- Cofre y equipos ----------------------------------------------------------------------------------------------


def _f(j, s, llave=None, abierto=None, prestadas=()):
    return {"jugador": j, "simbolo": s, "llave_ms": llave, "llave_lejos": 0, "abierto_ms": abierto,
            "combinacion_ok": 1, "prestadas": list(prestadas)}


def test_llave_de_un_dueno_que_nunca_juega():
    m = ["x", "y", "z"]
    filas = [_f("x", 0, 100, 500), _f("y", 1, 200, 600)]
    # z aún no ha llegado al cofre: pendiente, como siempre.
    assert cerradura.revisar(filas, m)["x"]["estado"] == "pendiente"
    # z ya lo dejó atrás sin ganar ▲: quien la tecleó sin pagar el +1 min no la oyó de nadie.
    r = cerradura.revisar(filas, m, pasados={"x", "y", "z"})
    assert r["x"] == {"estado": "dudoso", "motivos": ["llave_sin_ganar"]}
    # Si la jugó como prestada (pagando), está bien.
    filas = [_f("x", 0, 100, 500, prestadas=[2]), _f("y", 1, 200, 600, prestadas=[2])]
    assert cerradura.revisar(filas, m, pasados={"x", "y", "z"})["x"]["estado"] == "confirmado"


def test_sin_equipo_con_equipos_juega_solo():
    eq = {"lista": [{"id": "a"}, {"id": "b"}], "asignacion": {"p1": "a", "p2": "a", "p3": "b", "p4": "b"}}
    perfiles = ["p1", "p2", "p3", "p4", "p5"]
    assert equipos.grupo_de(eq, perfiles, "p1") == ("a", ["p1", "p2"])
    # Antes: ("", los cinco) y su cofre contaba a los de los equipos (y sus estrellas, dos veces).
    assert equipos.grupo_de(eq, perfiles, "p5") == ("solo:p5", ["p5"])
    assert equipos.grupo_de({}, perfiles, "p5") == ("", perfiles)
