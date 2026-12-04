# -*- coding: utf-8 -*-
"""Segunda pasada de los minijuegos (28/11).

- Faros, Mosaico y Eco rítmico conservan la partida al cerrar y abrir la hoja; las partidas van por jugador y nodo.
- Eco: reabrir con la secuencia vista cuenta como verla otra vez (+penaS); salir de la app se cobra UNA vez (+30 s).
- Trampa de palabras: reglas con «Empezar»; la ronda no corre mientras se abre la hoja.
- Interrogatorio con casos propios: el culpable viaja con hash, no en claro.
- El servidor rehace la solución de Interrogatorio, Mastermind y Balanza (logica_servidor.py, paridad con motor.ts).
- Suelo de Dinamo: fases × segundos.
"""
import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-juegos2-"))

import pytest  # noqa: E402

from backend.app.runtime import anti_cheat, evidencia, logica_servidor, minigames, mision  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
FRONT = RAIZ / "frontend" / "src" / "player"

CASOS = [
    {"pregunta": "¿Quién?", "regla": "Sólo uno dice la verdad", "culpable": 2,
     "sospechosos": [{"nombre": "Ana", "frase": "x"}, {"nombre": "Bea", "frase": "y"}, {"nombre": "Cris", "frase": "z"}]},
]


def _proyectado_interrogatorio():
    crudo = {"id": 31, "title": "I", "lat": 40.5, "lon": -3.5, "radius": 25,
             "minigame": {"type": "circuit_matrix", "config": {"game_id": "interrogatorio", "casos_propios": CASOS}}}
    return mision.project_stage_for_player(crudo, include_runtime=True, player_id="ANA")


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node:
        pytest.skip("no hay Node")
    if not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("frontend/node_modules sin instalar")
    proyectado = _proyectado_interrogatorio()
    casos = (proyectado.get("minigame") or {}).get("config", {}).get("casos_propios") or proyectado["config"]["casos_propios"]
    proceso = subprocess.run(
        [node, str(RAIZ / "tests" / "js" / "juegos2_28_11.cjs")],
        capture_output=True, text=True, encoding="utf-8", timeout=240, cwd=str(RAIZ),
        env={**os.environ, "SAGA_JUEGOS2": json.dumps({"casoPropio": casos[0]}, ensure_ascii=False)},
    )
    assert proceso.returncode == 0, proceso.stderr[-3000:]
    datos = json.loads(proceso.stdout)
    errores = {k: v for k, v in datos.items() if isinstance(v, dict) and "__error" in v}
    assert not errores, errores
    return datos


def test_partidas_por_jugador_y_nodo(js):
    assert js["partidas"] == {"deAna": 3, "deBea": None}


def test_faros_guarda_los_faros_ya_encendidos(js):
    assert js["farosGuardado"]["encendidos"] == 2 and js["farosNuevo"]["encendidos"] == 0
    f = (FRONT / "minigames" / "families" / "bearingHunt" / "FarosRuntimeScreen.tsx").read_text(encoding="utf-8")
    assert "penalizacionRef = useRef(guardada?.penalizacion ?? 0)" in f  # los barcos ya cobrados no vuelven a 0
    assert "partidasFaros.delete(claveNodo)" in f


def test_mosaico_guarda_el_tablero_y_los_movimientos(js):
    assert js["mosaicoGuardado"]["diecisiete"] and not js["mosaicoNuevo"]["diecisiete"]
    m = (FRONT / "minigames" / "families" / "placeMosaic" / "RuntimeScreen.tsx").read_text(encoding="utf-8")
    assert "phase: phase === 'preview' ? 'playing' : phase" in m  # al volver, sin vista previa gratis


def test_eco_reabrir_cuenta_como_verla_otra_vez(js):
    assert js["ecoEnTurno"] == {"turno": False, "empezar": False, "otraVez": True, "reabierta": True}
    assert js["ecoNuevo"]["empezar"] and not js["ecoNuevo"]["reabierta"]


def test_eco_salir_de_la_app_se_cobra_una_sola_vez():
    e = (FRONT / "minigames" / "families" / "sequenceCode" / "EcoRitmicoRuntimeScreen.tsx").read_text(encoding="utf-8")
    assert "useRegenerarAoOcultar(fase === 'escucha' || fase === 'turno', salirAMitad)" in e
    cuerpo = e.split("const salirAMitad = () => {", 1)[1].split("\n  }\n", 1)[0]
    assert "fallos" not in cuerpo  # sin los +10 s del juego: los +30 s los pone el antitrampas
    assert "t.salio(PENALIZACION_POR_SALIDA_MS / 1000)" in cuerpo


def test_trampa_tiene_reglas_con_empezar(js):
    assert js["trampaNueva"] == {"reglas": True, "pregunta": False, "comezado": 0}
    assert js["trampaGuardada"]["pregunta"] and not js["trampaGuardada"]["reglas"]
    hoja = (FRONT / "components" / "InteractionSheet.tsx").read_text(encoding="utf-8")
    assert "'trampa_palabras'," in hoja.split("const XOGOS_QUE_AVISAN", 1)[1].split("]", 1)[0]


def test_interrogatorio_sin_culpable_en_claro(js):
    texto = json.dumps(_proyectado_interrogatorio(), ensure_ascii=False)
    assert '"culpable"' not in texto and "culpable_hash" in texto
    assert js["propio"] == 2  # el móvil lo encuentra por el hash, también sin red


def test_el_generador_del_servidor_es_el_del_movil(js):
    for g in js["generadores"]:
        assert logica_servidor.generar_codigo(g["s"], g["largo"], g["simbolos"], g["repetir"]) == g["codigo"], g
        assert logica_servidor.bola_pesada(g["s"], g["bolas"]) == g["bola"], g
        assert logica_servidor.culpable_del_caso(g["s"], g["sosp"], g["meta"], g["mixta"]) == g["culpable"], g


def _nodo(game_id, **cfg):
    return {"id": 40, "interaction": {"type": "circuit_matrix", "config": {"game_id": game_id, **cfg}}}


@pytest.mark.parametrize("game_id", ["mastermind", "balanza", "interrogatorio"])
def test_el_servidor_rehace_la_solucion(game_id):
    nodo = _nodo(game_id, rounds=2, cases=2)
    config = minigames.normalize_minigame_config("circuit_matrix", nodo["interaction"]["config"])
    base = minigames.semilla_de_jugador(40, "ANA", game_id)
    n = logica_servidor.rondas_esperadas(game_id, config)
    buenas = [{"r": r, "i": 0, "s": logica_servidor.solucion(game_id, config, base, r, 0)} for r in range(1, n + 1)]
    ev = {"v": 1, "fallos": 0, "ms": 60000}
    assert evidencia.verificar_evidencia(nodo, "ANA", {**ev, "pruebas": buenas}, penalty_ms=0) == []
    # La de otro jugador no cuadra con la semilla de ANA.
    ajenas = [{**p, "s": logica_servidor.solucion(game_id, config, minigames.semilla_de_jugador(40, "BEA", game_id), p["r"], 0)}
              for p in buenas]
    if ajenas != buenas:
        motivos = [h["evidence"].get("motivo") for h in evidencia.verificar_evidencia(nodo, "ANA", {**ev, "pruebas": ajenas}, penalty_ms=0)]
        assert "solucion" in motivos
    # Faltan rondas.
    motivos = [h["evidence"].get("motivo") for h in evidencia.verificar_evidencia(nodo, "ANA", {**ev, "pruebas": buenas[:1]}, penalty_ms=0)]
    assert "faltan_rondas" in motivos
    # 4/12: sin pruebas no se puede rehacer: dudoso (antes pasaba sin revisar).
    assert [h["reason"] for h in evidencia.verificar_evidencia(nodo, "ANA", ev, penalty_ms=0)] == ["evidence_missing"]


def test_el_movil_manda_las_pruebas():
    comun = (FRONT / "minigames" / "families" / "logica" / "comun.tsx").read_text(encoding="utf-8")
    assert "pruebas: p.datos.pruebas" in comun
    for f in ("MastermindRuntimeScreen.tsx", "BalanzaRuntimeScreen.tsx", "InterrogatorioRuntimeScreen.tsx"):
        assert (FRONT / "minigames" / "families" / "logica" / f).read_text(encoding="utf-8").count("anotarPrueba(") >= 2, f


def test_suelo_de_dinamo():
    nodo = {"interaction": {"type": "motion_challenge", "config": {"game_id": "shake_charge", "dinamo_fases": 3, "dinamo_segundos": 12}}}
    assert anti_cheat._suelo_dinamo(nodo) == int(3 * 12 * 1000 * 0.9)
    assert anti_cheat.MINIGAME_HARD_FLOOR_MS_BY_GAME["shake_charge"] is anti_cheat._suelo_dinamo
