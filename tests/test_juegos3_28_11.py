# -*- coding: utf-8 -*-
"""Tercera pasada de los minijuegos (28/11): el servidor rehace la Matriz, el Laberinto y el Mosaico, suelo de Chispas
y el Eco sin doble cobro tras una salida contada. Todo anota; nada bloquea.
"""
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-juegos3-"))

import pytest  # noqa: E402

from backend.app.runtime import anti_cheat, evidencia, minigames, patrones_servidor as ps  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
FRONT = RAIZ / "frontend" / "src" / "player"


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node:
        pytest.skip("no hay Node")
    if not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("frontend/node_modules sin instalar")
    proceso = subprocess.run([node, str(RAIZ / "tests" / "js" / "juegos3_28_11.cjs")], capture_output=True, text=True,
                             encoding="utf-8", timeout=240, cwd=str(RAIZ))
    assert proceso.returncode == 0, proceso.stderr[-3000:]
    datos = json.loads(proceso.stdout)
    assert "__error" not in datos, datos
    return datos


def test_paridad_matriz(js):
    for c in js["circuitos"]:
        assert ps.camino_del_circuito(c["filas"], c["cols"], c["largo"], c["s"]) == c["camino"], c


def test_paridad_laberinto(js):
    for m in js["laberintos"]:
        lab = ps.laberinto(m["filas"], m["cols"], m["s"], m["agujeros"], m["llaves"], m["tope"])
        assert lab["paredes"] == m["paredes"], m["s"]
        assert (lab["meta"], lab["llaves"], lab["agujeros"]) == (m["meta"], m["llavesOut"], m["huecos"]), m["s"]


def test_paridad_mosaico(js):
    for m in js["mosaicos"]:
        assert ps.orden_del_mosaico(m["n"], m["s"]) == m["orden"], m
        assert ps.giros_del_mosaico(m["n"], m["girar"], m["s"]) == m["giros"], m


def _nodo(game_id, familia="circuit_matrix", **cfg):
    return {"id": 50, "interaction": {"type": familia, "config": {"game_id": game_id, **cfg}}}


def test_matriz_el_camino_de_otro_no_cuadra():
    nodo = _nodo("logic_circuit", grid_rows=6, grid_cols=6, path_length=10)
    config = minigames.normalize_minigame_config("circuit_matrix", nodo["interaction"]["config"])
    filas, cols, largo = ps.medidas_del_circuito(config)
    bueno = ps.camino_del_circuito(filas, cols, largo, f"{minigames.semilla_de_jugador(50, 'ANA', 'logic_circuit')}:3")
    assert evidencia.verificar_evidencia(nodo, "ANA", {"v": 1, "i": 3, "camino": bueno}) == []
    malos = evidencia.verificar_evidencia(nodo, "BEA", {"v": 1, "i": 3, "camino": bueno})
    assert [h["evidence"]["motivo"] for h in malos] == ["camino"]
    # 4/12: sin camino (y la Matriz es «uno nuevo cada partida» por defecto) queda dudoso.
    config_azar = config.get("pattern_mode") == "random_each_game"
    assert [h["reason"] for h in evidencia.verificar_evidencia(nodo, "ANA", {"v": 1})] == (["evidence_missing"] if config_azar else [])


def test_laberinto_llaves_meta_y_minimos():
    nodo = _nodo("tilt_maze", grid_rows=21, grid_cols=21, time_limit_s=150, hole_count=6, collectible_count=3)
    config = minigames.normalize_minigame_config("circuit_matrix", nodo["interaction"]["config"])
    semilla = minigames.project_seeds_for_player(config, 50, "ANA")["maze_seed"]
    lab = ps.laberinto_de_config(config, semilla)
    minimo = ps.pasos_minimos(lab)
    assert minimo and minimo > 0
    ev = {"v": 1, "semilla": semilla, "meta": lab["meta"], "llaves": lab["llaves"], "pasos": minimo + 12, "ms": 90_000}
    assert evidencia.verificar_evidencia(nodo, "ANA", ev) == []
    assert evidencia.verificar_evidencia(nodo, "ANA", {**ev, "pasos": minimo - 1})[0]["reason"] == "evidence_too_fast"
    assert evidencia.verificar_evidencia(nodo, "ANA", {**ev, "ms": 500})[0]["reason"] == "evidence_too_fast"
    assert evidencia.verificar_evidencia(nodo, "ANA", {**ev, "meta": lab["meta"] + 1})[0]["evidence"]["motivo"] == "laberinto"
    assert evidencia.verificar_evidencia(nodo, "BEA", ev)[0]["evidence"]["motivo"] == "semilla"


def test_mosaico_menos_movimientos_de_los_posibles():
    nodo = _nodo("place_mosaic", grid_size=4, rotate_pieces=True)
    semilla = f"{minigames.semilla_de_jugador(50, 'ANA', 'place_mosaic')}:2"
    orden = ps.orden_del_mosaico(16, semilla)
    giros = ps.giros_del_mosaico(16, True, semilla)
    minimo = ps.movimientos_minimos(orden, giros)
    assert minimo > 0
    assert evidencia.verificar_evidencia(nodo, "ANA", {"v": 1, "i": 2, "moves": minimo}) == []
    assert evidencia.verificar_evidencia(nodo, "ANA", {"v": 1, "i": 2, "moves": minimo - 1})[0]["reason"] == "evidence_too_fast"


def test_movimientos_minimos():
    assert ps.movimientos_minimos([0, 1, 2], [0, 0, 0]) == 0
    assert ps.movimientos_minimos([1, 0, 2], [0, 0, 0]) == 1
    assert ps.movimientos_minimos([1, 2, 0], [0, 3, 0]) == 2 + 1


def test_suelo_de_chispas():
    nodo = _nodo("spark_radar", target_hits=20, spawn_interval_ms=700, speed_ramp=0.25)
    esperado = 700 + sum(max(220, 700 * (1 - 0.25 * k / 20)) for k in range(1, 20))
    assert anti_cheat._suelo_chispas(nodo) == int(esperado * 0.9)
    assert anti_cheat.MINIGAME_HARD_FLOOR_MS_BY_GAME["spark_radar"] is anti_cheat._suelo_chispas
    # speed_ramp 0 en el móvil es «sin número» (readNumber): vale el 0,25 de serie.
    assert anti_cheat._suelo_chispas(_nodo("spark_radar", target_hits=20, spawn_interval_ms=700, speed_ramp=0)) == int(esperado * 0.9)


def test_semillas_por_jugador_para_matriz_y_mosaico():
    for juego in ("logic_circuit", "place_mosaic"):
        a = minigames.project_seeds_for_player({"game_id": juego}, 50, "ANA")["seed"]
        b = minigames.project_seeds_for_player({"game_id": juego}, 50, "BEA")["seed"]
        assert a and a != b


def test_el_movil_manda_la_evidencia_y_siembra():
    f = FRONT / "minigames" / "families"
    circuito = (f / "circuitMatrix" / "RuntimeScreen.tsx").read_text(encoding="utf-8")
    assert "${Date.now()}:${Math.random()}" not in circuito and "useState(siguienteSemilla)" in circuito
    assert "registrarEvidencia(claveNodo, { game: 'logic_circuit', i: intentoRef.current, camino: path })" in circuito
    mosaico = (f / "placeMosaic" / "RuntimeScreen.tsx").read_text(encoding="utf-8")
    assert "Math.random()" not in mosaico and "game: 'place_mosaic', i: intentoRef.current, moves" in mosaico
    laberinto = (f / "tiltMaze" / "RuntimeScreen.tsx").read_text(encoding="utf-8")
    assert "pasos: pasosRef.current" in laberinto and "semilla: sessionSeed" in laberinto


def test_eco_no_cobra_dos_veces_tras_una_salida_contada():
    anti = (FRONT / "hooks" / "useAntiTrampas.ts").read_text(encoding="utf-8")
    assert "ultimaSalidaCobradaEn = Date.now()" in anti
    eco = (FRONT / "minigames" / "families" / "sequenceCode" / "EcoRitmicoRuntimeScreen.tsx").read_text(encoding="utf-8")
    assert "msDesdeLaUltimaSalidaCobrada() < 3000" in eco
    assert "if (!trasSalidaRef.current) {" in eco
