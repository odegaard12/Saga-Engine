# -*- coding: utf-8 -*-
"""Auditoría integral de los minijuegos (4/12).

- La revisión de la evidencia usa la config NORMALIZADA (la del móvil) para lo que cuesta un fallo: un jugador honesto
  de Eco rítmico o con `penalty_s` fuera de rango ya no queda marcado.
- Un tiempo negativo cuenta como demasiado rápido (antes se libraba con `0 <= ms`).
- Ningún juego anima en bucle box-shadow/filter, ni usa backdrop-filter donde debajo se mueve algo.
"""
import os
import re
import tempfile
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-auditoria-juegos-"))

import pytest  # noqa: E402

from backend.app.runtime import evidencia, minigames  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
FAMILIAS = RAIZ / "frontend" / "src" / "player" / "minigames" / "families"


def _nodo(game_id, **cfg):
    return {"id": 40, "interaction": {"type": "circuit_matrix", "config": {"game_id": game_id, **cfg}}}


def _motivos(hallazgos):
    return {str(h) for h in hallazgos}


def test_eco_honesto_con_dos_fallos_no_queda_marcado():
    # 10 s por fallo (lo que cobra el móvil por defecto): 2 fallos = 20 s.
    h = evidencia.verificar_evidencia(_nodo("sequence_code"), "ANA", {"v": 1, "fallos": 2, "ms": 60000}, penalty_ms=20000)
    assert not any("evidence_penalty_mismatch" in m for m in _motivos(h)), h


def test_penalty_s_fuera_de_rango_se_recorta_como_en_el_movil():
    # Guardado 200 s; el normalizador (y el móvil) lo dejan en 120.
    assert minigames.normalize_minigame_config("circuit_matrix", {"game_id": "mastermind", "penalty_s": 200})["penalty_s"] == 120
    h = evidencia.verificar_evidencia(_nodo("mastermind", penalty_s=200), "ANA", {"v": 1, "fallos": 1, "ms": 60000}, penalty_ms=120000)
    assert not any("evidence_penalty_mismatch" in m for m in _motivos(h)), h
    # Pero quien se ahorra la penalización sigue marcado.
    h = evidencia.verificar_evidencia(_nodo("mastermind", penalty_s=200), "ANA", {"v": 1, "fallos": 2, "ms": 60000}, penalty_ms=0)
    assert any("evidence_penalty_mismatch" in m for m in _motivos(h)), h


@pytest.mark.parametrize("game_id", ["mastermind", "balanza", "interrogatorio", "sequence_code"])
def test_tiempo_negativo_es_demasiado_rapido(game_id):
    h = evidencia.verificar_evidencia(_nodo(game_id), "ANA", {"v": 1, "fallos": 0, "ms": -5}, penalty_ms=0)
    assert any("evidence_too_fast" in m for m in _motivos(h)), h


def _fuentes():
    for f in list(FAMILIAS.rglob("*.css")) + list(FAMILIAS.rglob("*.tsx")):
        if "grupo" in f.parts:  # juegos de grupo nuevos: los lleva otra tarea
            continue
        yield f, f.read_text(encoding="utf-8")


def test_ninguna_animacion_en_bucle_anima_box_shadow_ni_filter():
    caras = re.compile(r"\b(box-shadow|filter|backdrop-filter)\s*:")
    malos = []
    for f, s in _fuentes():
        bucles = set(re.findall(r"animation\s*:\s*['\"`]?([\w-]+)[^;\n]*infinite", s))
        for m in re.finditer(r"@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}", s):
            if m.group(1) in bucles and caras.search(m.group(2)):
                malos.append(f"{f.name}: {m.group(1)}")
    assert not malos, malos


def test_sin_transiciones_de_box_shadow_ni_filter_en_los_juegos():
    # [^;{}]: también las transiciones escritas en varias líneas (la de las fichas del Eco se colaba así).
    malos = [f.name for f, s in _fuentes() if re.search(r"transition\s*:[^;{}]*\b(box-?[sS]hadow|filter)\b", s)]
    assert not malos, malos


def test_no_se_selecciona_texto_dentro_del_juego():
    css = (RAIZ / "frontend" / "src" / "player" / "components" / "minijuegos-hoja.css").read_text(encoding="utf-8")
    assert re.search(r"\.mg-juego \{\s*-webkit-user-select: none;\s*user-select: none;\s*-webkit-touch-callout: none;", css)


def test_sin_backdrop_filter_en_los_juegos_activos():
    # Faros (las olas derivan debajo de los botones), la tarjeta del punto de control (el mapa se ve por la hoja) y el
    # Mosaico. Los tableros que minijuegos-hoja.css ya anula con !important no cuentan.
    for nombre in ("bearingHunt/FarosRuntimeScreen.tsx", "signalHunt/CheckpointRuntimeScreen.tsx", "placeMosaic/RuntimeScreen.tsx"):
        assert not re.search(r"backdrop-?[fF]ilter\s*:", (FAMILIAS / nombre).read_text(encoding="utf-8")), nombre
