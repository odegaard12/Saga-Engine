# -*- coding: utf-8 -*-
"""12/12/2026: revisión de los minijuegos de la ruta (Chispas, Matriz de circuitos, Mosaico, Laberinto) con el banco
`jugar-juegos`. Cada test es un fallo arreglado; leen el código fuente, como el resto de la suite."""
from pathlib import Path

JUEGOS = Path(__file__).resolve().parent.parent / "frontend" / "src" / "player" / "minigames" / "families"


def leer(rel: str) -> str:
    return (JUEGOS / rel).read_text(encoding="utf-8-sig")


def test_chispas_sin_emoji_y_doble_toque_en_comenzar_no_rehace_la_partida():
    s = leer("sparkRadar/RuntimeScreen.tsx")
    assert "📡" not in s and "objetos3d/chispa.webp" in s and "objetos3d/chispa_falsa.webp" in s
    assert "if (phase === 'playing') return\n    reset()" in s


def test_matriz_doble_toque_en_empezar_ya_no_saca_otro_camino():
    s = leer("circuitMatrix/RuntimeScreen.tsx")
    assert "if (faseRef.current === 'preview' || faseRef.current === 'playing') return" in s


def test_mosaico_la_vista_previa_no_tapa_la_foto():
    s = leer("placeMosaic/RuntimeScreen.tsx")
    bloque = s.split(".mosaic-preview-overlay {")[1].split("}")[0]
    assert "position: absolute" not in bloque and "position: static" in bloque

