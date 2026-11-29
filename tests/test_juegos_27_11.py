# -*- coding: utf-8 -*-
"""Pasada de los minijuegos (27/11): fallos con un caso que los dispara, uno por prueba.

- La matriz colgaba el móvil con caminos largos y en 7×7 nunca usaba la última fila ni columna.
- El caso de reserva del Interrogatorio tenía dos culpables posibles.
- Reiniciar la partida dejaba los fallos del nodo a medias en memoria.
- Sin red, «OK» superaba un nodo QR (con red no).
- Recargar borraba las salidas de la app ya cobradas (+30 s).
- Mastermind sin repetir y con más posiciones que símbolos no se podía ganar; la balanza aceptaba más bolas de las que
  separan sus pesadas.
- El suelo del antitrampas de `rumbo_doble` seguía siendo el del juego viejo (2 × 1,2 s) y no el de Faros.
- Cuenta las señales: «07» contaba como fallo, la proximidad se leía donde no está y sin el margen de la precisión.
"""
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-juegos-27-11-"))

import pytest  # noqa: E402

from backend.app.runtime import anti_cheat, minigames, mision  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
FRONT = RAIZ / "frontend" / "src" / "player"


def _nodo_para_el_movil(kind):
    crudo = {"id": 7, "title": "Nodo", "lat": 40.5, "lon": -3.5, "radius": 25,
             "minigame": {"type": "circuit_matrix", "config": {"game_id": "logic_circuit"}}}
    nodo = mision.normalize_stage(crudo)
    return {**crudo, "kind": kind, "success": mision.exito_para_el_jugador(nodo), "config": {}}


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node:
        pytest.skip("no hay Node")
    if not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("frontend/node_modules sin instalar")
    entrada = {"nodos": {"minijuego": _nodo_para_el_movil("minijuego"), "qr": _nodo_para_el_movil("qr")}}
    proceso = subprocess.run(
        [node, str(RAIZ / "tests" / "js" / "juegos_27_11.cjs")],
        capture_output=True, text=True, encoding="utf-8", timeout=240, cwd=str(RAIZ),
        env={**os.environ, "SAGA_JUEGOS": json.dumps(entrada, ensure_ascii=False)},
    )
    assert proceso.returncode == 0, proceso.stderr[-3000:]
    datos = json.loads(proceso.stdout)
    assert "__error" not in datos, datos
    return datos


def test_la_matriz_no_cuelga_con_un_camino_largo(js):
    # Antes: 46,8 s con 34 casillas en 6×6.
    assert js["largo"]["ms"] < 5000
    assert js["largo"]["casillas"] == 34 == js["largo"]["unicas"]


def test_la_matriz_7x7_usa_todo_el_tablero(js):
    assert js["sieteUsaBorde"] >= 10


def test_el_caso_de_reserva_del_interrogatorio_tiene_un_solo_culpable(js):
    assert js["reserva"] == [1]
    assert "culpable: 1," in (FRONT / "minigames" / "families" / "logica" / "motor.ts").read_text(encoding="utf-8")


def test_mastermind_con_mas_posiciones_que_simbolos_se_puede_ganar(js):
    assert js["codigo5de4"] == 5
    m = (FRONT / "minigames" / "families" / "logica" / "MastermindRuntimeScreen.tsx").read_text(encoding="utf-8")
    assert "const repetir = cfg.repeats === true || largo > simbolos" in m
    cfg = minigames.normalize_minigame_config(
        "circuit_matrix", {"game_id": "mastermind", "code_length": 5, "symbols": 4, "repeats": False}
    )
    assert cfg["symbols"] >= cfg["code_length"]


def test_la_balanza_no_pide_adivinar():
    cfg = minigames.normalize_minigame_config("circuit_matrix", {"game_id": "balanza", "balls": 27, "weighings": 2})
    assert cfg["balls"] <= 3 ** cfg["weighings"]


def test_reiniciar_la_partida_vacia_tambien_la_memoria(js):
    assert js["partidas"] == {"antes": 3, "despues": None}


def test_sin_red_ok_no_supera_un_nodo_qr(js):
    assert js["sinRed"] == {"minijuego": True, "qr": False}


def test_las_salidas_cobradas_sobreviven_a_recargar():
    f = (FRONT / "hooks" / "useAntiTrampas.ts").read_text(encoding="utf-8")
    assert "partidasGuardadas<number>('salidas')" in f
    assert "useState(() => salidasDe(nodoId))" in f
    assert "salidasGuardadas.set(nodoId, total)" in f


def test_suelo_de_faros():
    nodo = {"interaction": {"type": "bearing_hunt", "config": {"game_id": "rumbo_doble"}}}
    assert anti_cheat._suelo_rumbo_doble(nodo) == 6 * 3000


def test_cuenta_las_senales():
    f = (FRONT / "minigames" / "families" / "signalHunt" / "CuentaSenalesRuntimeScreen.tsx").read_text(encoding="utf-8")
    assert "sha256Hex(`${salt}:${String(Number(digits))}`)" in f
    assert "entrada.entry?.require_proximity !== false" in f
    assert "sigueDentro(distance, radius, appPosition ? appAccuracy : null, true)" in f
    host = (FRONT / "minigames" / "core" / "FamilyRuntimeHost.tsx").read_text(encoding="utf-8")
    assert "appAccuracy={appAccuracy}" in host.split("CuentaSenalesRuntimeScreen", 2)[2]


def test_trampa_de_palabras_baraja_las_opciones_por_jugador():
    preguntas = [{"question": f"P{i}", "options": ["buena", "mala1", "mala2", "mala3"], "correct_index": 0}
                 for i in range(6)]
    cfg = {"questions": preguntas, "n_rounds": 6}
    posiciones = set()
    for jugador in ("A", "B", "C"):
        rondas = minigames.word_trap_server_rounds(cfg, 7, jugador)
        assert rondas == minigames.word_trap_server_rounds(cfg, 7, jugador)  # determinista (sin red, recargar)
        for r in rondas:
            assert r["options"][r["correct_index"]] == "buena"
            posiciones.add(r["correct_index"])
    assert len(posiciones) > 1  # la buena ya no es siempre la A


def test_cuenta_las_senales_sin_gps_paga_el_respaldo(monkeypatch):
    import main
    from backend.app.runtime import proximidad

    monkeypatch.setattr(main, "COBRAR_CHECKPOINT_SIN_GPS", True)  # conftest lo apaga para las demás pruebas

    cuenta = {"id": "c0", "type": "signal_hunt", "config": {"game_id": "cuenta_senales"}}
    sin_gps = {"veredicto": proximidad.SIN_GPS}
    assert main.penalizacion_checkpoint_sin_gps(0, cuenta, sin_gps) == main.penalizacion_de_respaldo_ms("c0")
    assert main.penalizacion_checkpoint_sin_gps(0, cuenta, {"veredicto": proximidad.CERCA}) == 0
    otro = {"id": "m0", "type": "signal_hunt", "config": {"game_id": "spark_radar"}}
    assert main.penalizacion_checkpoint_sin_gps(0, otro, sin_gps) == 0
