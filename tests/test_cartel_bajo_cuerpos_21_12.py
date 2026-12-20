"""21/12 (el dueño: «la foto nunca puede ponerse encima de un personaje»): la placa del cartel no escribe profundidad y se pinta la primera."""
from pathlib import Path

SRC = (Path(__file__).resolve().parents[1] / "frontend/src/player/components/mapa/cartelesDeFotos.ts").read_text(encoding="utf-8")


def test_placa_sin_profundidad_y_primera():
    assert "alphaTest: 0.5, depthWrite: false" in SRC
    assert "tarjeta.renderOrder = ORDEN_DE_LA_PLACA" in SRC
    assert "const ORDEN_DE_LA_PLACA = -2000" in SRC
