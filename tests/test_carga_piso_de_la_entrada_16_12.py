# -*- coding: utf-8 -*-
"""16/12 (6.12.64 en el iPhone: «94, 98, 90, 90…»): la cifra baja al cambiar de pantalla de carga (la de bajar, la de comprobar, el velo del mapa
son montajes distintos). Lo enseñado por cualquiera es el suelo de la siguiente de la entrada, no sólo de la de `continuar`."""
from pathlib import Path

C = (Path(__file__).resolve().parent.parent / "frontend/src/player/components/PantallaDeCarga.tsx").read_text(encoding="utf-8")


def test_una_pantalla_nueva_de_la_entrada_no_ensena_menos_que_la_anterior():
    assert "useRef(continuar ? ultimoPctMostrado : modo === 'entrada' ? pisoDeLaEntrada() : 0)" in C
    assert "ultimoPctEn = Date.now()" in C
    assert "ultimoPctMostrado < 100 && Date.now() - ultimoPctEn < 30_000" in C
