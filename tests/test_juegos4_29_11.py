# -*- coding: utf-8 -*-
"""Cuarta pasada de los minijuegos (29/11).

- Mosaico: una salida cobrada vuelve a montar el juego (la `key` de la hoja); el tablero nuevo tiene que estar ya
  guardado, o el montaje nuevo recupera el de antes de salir (el de la captura).
- Matriz: dos toques rápidos en casillas DISTINTAS valen los dos; sólo se ignora el rebote en la misma.
- Chispas: el tiempo del resumen no suma lo que restan las rojas (eso ya va en «Penalización») y los toques al aire no
  se llaman «señales falsas».
- Audio: si el sistema corta el micrófono (una llamada, otra app) se vuelve a ofrecer «Activar micrófono».
- Chispas (decisión del organizador): cada roja y cada toque al aire cuestan UNA vez, sus segundos de la cuenta atrás;
  ya no suman al tiempo del nodo.
- Chispas, Laberinto, Matriz y Mosaico mandan la victoria al ganar (o a la cola sin red), una sola vez; «Continuar» sólo
  cierra la hoja. Antes cerrar con la X o recargar en la pantalla de resultado obligaba a repetir el juego.
"""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

RAIZ = Path(__file__).resolve().parent.parent
JUEGOS = RAIZ / "frontend" / "src" / "player" / "minigames"


def _leer(ruta: str) -> str:
    return (JUEGOS / ruta).read_text(encoding="utf-8")


def _trozo(texto: str, desde: str, hasta: str) -> str:
    inicio = texto.index(desde)
    return texto[inicio:texto.index(hasta, inicio)]


def test_mosaico_guarda_el_tablero_nuevo_al_barajar():
    m = _leer("families/placeMosaic/RuntimeScreen.tsx")
    reset = _trozo(m, "const reset = useCallback(", "useRegenerarAoOcultar(")
    # Se guarda en el mismo momento, no en el efecto del siguiente render (que no llega si el juego se desmonta).
    assert "tableros.set(claveNodo" in reset
    assert reset.index("tableros.set(claveNodo") < reset.index("setOrder(")


def test_matriz_no_tira_toques_rapidos_en_otra_casilla():
    m = _leer("families/circuitMatrix/RuntimeScreen.tsx")
    press = _trozo(m, "const pressCell = useCallback(", "const continueRoute")
    assert "ultimaCeldaRef.current === key &&" in press
    assert "if (now - lastTapAtRef.current < 160) return" not in press


def test_chispas_tiempo_y_fallos_claros():
    s = _leer("families/sparkRadar/RuntimeScreen.tsx")
    assert "restadoMsRef.current" in _trozo(s, "tx.tiempo(", "</p>")
    t = _leer("core/textos.ts")
    assert "señal falsa' : 'señales falsas'}: `" not in t
    assert "sinal falsa' : 'sinais falsas'}: `" not in t
    assert "Falsas tocadas" not in t


def test_audio_vuelve_a_ofrecer_el_microfono_si_se_corta():
    a = _leer("families/audioChallenge/AudioChallengeRuntime.tsx")
    assert "addEventListener('ended'" in a
    assert "t.microfonoCortado" in a
    t = _leer("core/textos.ts")
    assert t.count("microfonoCortado:") == 2


@pytest.fixture(scope="module")
def js():
    node = shutil.which("node")
    if not node:
        pytest.skip("no hay Node")
    if not (RAIZ / "frontend" / "node_modules" / "typescript").exists():
        pytest.skip("frontend/node_modules sin instalar")
    proceso = subprocess.run(
        [node, str(RAIZ / "tests" / "js" / "juegos4_29_11.cjs")],
        capture_output=True, text=True, encoding="utf-8", timeout=240, cwd=str(RAIZ),
    )
    assert proceso.returncode == 0, proceso.stderr[-3000:]
    datos = json.loads(proceso.stdout)
    assert "__error" not in datos, datos
    return datos


def test_la_victoria_se_envia_una_sola_vez(js):
    assert js["aceptada"]["trasGanar"] == {"envios": 1, "estado": "enviada"}
    assert js["aceptada"]["envios"] == 1  # «Continuar» no manda otra
    assert js["otroEnMarcha"]["envios"] == 1 and js["otroEnMarcha"]["estado"] == "enviada"
    assert js["rechazada"]["trasGanar"]["estado"] == "rechazada"
    assert js["rechazada"]["envios"] == 2 and js["rechazada"]["estado"] == "enviada"


def test_los_juegos_con_resultado_envian_al_ganar():
    host = _leer("core/FamilyRuntimeHost.tsx")
    for juego, ganado in (
        ("families/sparkRadar/RuntimeScreen.tsx", "useVictoriaAlMomento(phase === 'won'"),
        ("families/tiltMaze/RuntimeScreen.tsx", "useVictoriaAlMomento(\n    phase === 'success'"),
        ("families/circuitMatrix/RuntimeScreen.tsx", "useVictoriaAlMomento(\n    phase === 'success'"),
        ("families/placeMosaic/RuntimeScreen.tsx", "useVictoriaAlMomento(\n    canContinue"),
    ):
        fuente = _leer(juego)
        assert ganado in fuente, juego
        assert "victoria.continuar" in fuente, juego
    # 30/11: la Cerradura de tres llaves también cierra con «Seguir la ruta» (onCerrar), y gana con quedarse=true.
    assert host.count("onWin={onWinAlMomento}") == 4 and host.count("onCerrar={onCerrar}") == 7  # + Semáforo y Contrabando
    hoja = (RAIZ / "frontend" / "src" / "player" / "components" / "InteractionSheet.tsx").read_text(encoding="utf-8")
    assert "onSubmitCode('OK', tempo, castigo, false, quedarse)" in hoja
    assert "onCerrar={handleClose}" in hoja
    envio = (RAIZ / "frontend" / "src" / "player" / "avance" / "enviarCodigo.ts").read_text(encoding="utf-8")
    assert envio.count("if (!mantenerHoja) entorno.cerrarHoja()") == 2  # con red y sin red


def test_chispas_cada_fallo_cuesta_una_vez():
    s = _leer("families/sparkRadar/RuntimeScreen.tsx")
    assert "() => onWin(0)" in s and "partidasGuardadas" not in s
    fallo = _trozo(s, "const sumarFallo = () => {", "\n  }")
    assert "endsAtRef.current -= echoPenaltyS * 1000" in fallo
    t = _leer("core/textos.ts")
    assert "suman +${segundos} s" not in t and "soman +${segundos} s" not in t
