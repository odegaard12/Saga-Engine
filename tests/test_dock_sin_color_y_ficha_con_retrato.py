# -*- coding: utf-8 -*-
"""12/12, feedback del iPhone: dos arreglos de la app del jugador, uno por test.

1. Mochila y Ferramentas se ponian azules (`--theme-primary`) al abrir su hoja: no cambian de color.
2. La ficha de un companero pinta su retrato en el sitio del muneco desde el primer fotograma y lo funde al llegar el 3D.
"""
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
SRC = RAIZ / "frontend" / "src"


def _leer(*partes):
    return SRC.joinpath(*partes).read_text(encoding="utf-8")


def test_el_dock_no_cambia_de_color_al_abrir_su_hoja():
    hud = _leer("player", "components", "PlayerHud.tsx")
    assert "dockButtonActive" not in hud
    assert "detailsOpen ? dock" not in hud and "toolsOpen ? dock" not in hud
    css = _leer("mobile-themes.css")
    bloque = css[css.index("body[class*='theme-'] .saga-hud-dock button {") : css.index("body[class*='theme-'] .saga-hud-dock button:active")]
    assert "color" not in bloque.replace("-webkit-tap-highlight-color", "")
    assert "user-select: none" in bloque


def test_la_ficha_pinta_su_retrato_antes_que_el_muneco():
    ficha = _leer("player", "avatares3d", "mixamo", "FichaDeJugador.tsx")
    assert "modeloListo" in ficha
    # El retrato ya no depende de `sinModelo`: esta siempre montado.
    assert "if (!caja || !sinModelo) return" not in ficha
    assert 'data-listo={modeloListo && !sinModelo' in ficha
    css = _leer("player", "avatares3d", "mixamo", "ficha.css")
    assert ".saga-ficha-sin-modelo[data-listo]" in css
