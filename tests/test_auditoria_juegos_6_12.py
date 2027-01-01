# -*- coding: utf-8 -*-
"""Auditoría de minijuegos antes de una partida (6/12). Un test por fallo arreglado.

- Mapa mudo: «He llegado» mira las celdas de llegada, no el círculo difuso (150-400 m) del nodo.
- Cuenta las señales: la pista «te pasas / te quedas corto» se guarda; cerrar y abrir la hoja no la vuelve a dar.
- Mosaico: la evidencia se registra al enviar (tras recargar en la pregunta final ya no sale «evidence_missing»).
- Interrogatorio: el fallo queda pendiente en el acto y se cobra al volver si la app se cerró durante el temblor.
- Contrabando: quien se queda sin dados sigue pudiendo apuntar dudas (si no, no acababa nunca).
- Semáforo: «¡Listos!» tras recargar no pone a cero ni los intentos ni el reloj de la ronda.
- Juegos de grupo: el informe de antes de reiniciar a un jugador no cuenta (como en la Cerradura).
- Cerradura: la espera tras los fallos se guarda con el cofre.
"""
import json
import os
import re
import shutil
import sqlite3
import subprocess
import tempfile
from pathlib import Path

os.environ.setdefault("ADMIN_PASS", "pytest_admin_password")
os.environ.setdefault("SAGA_DATA_DIR", tempfile.mkdtemp(prefix="saga-test-auditoria-6-12-"))

import pytest  # noqa: E402

from backend.app.runtime import grupo, mision  # noqa: E402

RAIZ = Path(__file__).resolve().parent.parent
FAM = RAIZ / "frontend" / "src" / "player" / "minigames" / "families"
PUNTO = {"lat": 40.0, "lon": -3.0}


def _mapa_mudo():
    crudo = {
        "id": "nodo-mm-612", "version": 2, "enabled": True,
        "presentation": {"title": "Busca", "content": "x"},
        "location": {**PUNTO, "radius_m": 20},
        "entry": {"mode": "gps", "require_proximity": True, "allow_debug_bypass": True,
                  "allow_manual_fallback_without_gps": False},
        "interaction": {"type": "signal_hunt",
                        "config": {"game_id": "mapa_mudo", "objective": "mapa_mudo", "search_radius_m": 250}},
        "success": {"conditions": [{"kind": "minigame_ok", "value": "OK"}]},
        "messages": {"hint": "", "gps_unavailable": "", "locked": ""},
        "requirements": {"items": []},
    }
    return mision.project_stage_for_player(crudo, include_runtime=True, player_id="ANA")


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node:
        pytest.skip("no hay Node")
    if not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("frontend/node_modules sin instalar")
    stage = _mapa_mudo()
    proceso = subprocess.run(
        [node, str(RAIZ / "tests" / "js" / "auditoria_juegos_6_12.cjs")],
        capture_output=True, text=True, encoding="utf-8", timeout=240, cwd=str(RAIZ),
        env={**os.environ, "SAGA_AUDITORIA_6_12": json.dumps({"mapaMudo": stage, "punto": PUNTO}, default=str)},
    )
    assert proceso.returncode == 0, proceso.stderr[-3000:]
    datos = json.loads(proceso.stdout)
    errores = {k: v for k, v in datos.items() if isinstance(v, dict) and "__error" in v}
    assert not errores, errores
    return datos


def test_mapa_mudo_no_se_completa_desde_el_centro_difuso(js):
    stage = _mapa_mudo()
    # El centro que ve el móvil está lejos del punto (si no, la prueba no prueba nada).
    assert abs(stage["lat"] - PUNTO["lat"]) + abs(stage["lon"] - PUNTO["lon"]) > 1e-4
    # 01/01: y sin distancia: va al centro difuso, que está movido a propósito, y guiaba hasta un sitio equivocado.
    assert js["mapaMudoEnElCentroDifuso"] == {"hayBoton": True, "habilitado": False, "distancia": False}
    assert js["mapaMudoEnElPunto"] == {"hayBoton": True, "habilitado": True, "distancia": False}
    hud = (RAIZ / "frontend/src/player/components/PlayerHud.tsx").read_text(encoding="utf-8")
    assert "distanceMeters === null || String(currentStage?.kind || '') === 'mapa_mudo'" in hud


def test_contrabando_el_eliminado_sigue_apuntando_dudas(js):
    d = js["dudoEliminado"]
    assert d["mesa"], d
    dudo = [b for b in d["botones"] if "Dudo" in b["texto"]]
    assert dudo and not dudo[0]["deshabilitado"], d


def _src(rel):
    return (FAM / rel).read_text(encoding="utf-8")


def test_cuenta_senales_guarda_la_pista_usada():
    s = _src("signalHunt/CuentaSenalesRuntimeScreen.tsx")
    assert "new Set(guardada?.pistas ?? [])" in s
    assert "pistas: [...pistaUsadaRef.current]" in s
    # El test de niveles busca esta línea tal cual.
    assert "pistaUsadaRef.current.has(preguntaIdx)" in s


def test_mosaico_registra_la_evidencia_al_enviar():
    s = _src("placeMosaic/RuntimeScreen.tsx")
    envio = s[s.index("useVictoriaAlMomento(\n"):]
    envio = envio[: envio.index("onWin(")]
    assert "registrarEvidencia(claveNodo, { game: 'place_mosaic', i: intentoRef.current, moves })" in envio


def test_interrogatorio_cobra_el_fallo_pendiente_al_volver():
    s = _src("logica/InterrogatorioRuntimeScreen.tsx")
    acusar = s[s.index("const acusar"): s.index("const elegir")]
    # Apuntado antes del temporizador del temblor.
    assert acusar.index("falloPendiente = true") < acusar.index("window.setTimeout")
    assert re.search(r"if \(partida\.datos\.falloPendiente\)\s*cambiar\(\(p\) => \{\s*p\.fallos \+= 1\s*p\.intento \+= 1", s)


def test_semaforo_listos_no_reinicia_la_ronda():
    s = _src("grupo/SemaforoRuntimeScreen.tsx")
    listos = s[s.index("function listos()"): s.index("function cerrarFila")]
    assert "intentos: 0" not in listos and "tecleado: []" not in listos
    assert "rondaInicioMs: estado.rondaInicioMs || Date.now()" in listos
    cerrar = s[s.index("function cerrarFila"): s.index("function mostrarMensaje")]
    assert cerrar.count("rondaInicioMs: 0") == 2


def test_cerradura_guarda_la_espera_tras_fallos():
    s = _src("cerradura/CerraduraRuntimeScreen.tsx")
    assert "useState(() => estado.bloqueadoHasta || 0)" in s
    assert "bloqueadoHasta: Date.now() + espera" in s


def test_grupo_ignora_el_informe_anterior_al_reinicio():
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.execute("CREATE TABLE juegos_grupo (nodo TEXT, jugador TEXT, juego TEXT, equipo TEXT, datos TEXT, fin_ms INTEGER)")
    conn.execute("INSERT INTO juegos_grupo VALUES ('7', 'Ana', 'dudo_contrabando', 'e', '{\"x\":1}', 1000)")
    conn.execute("INSERT INTO juegos_grupo VALUES ('7', 'Bea', 'dudo_contrabando', 'e', '{\"x\":2}', 1000)")
    filas = grupo._filas_de(conn, "7", {"Ana": 5000, "Bea": 0})
    assert set(filas) == {"Bea"}
    assert set(grupo._filas_de(conn, "7")) == {"Ana", "Bea"}
