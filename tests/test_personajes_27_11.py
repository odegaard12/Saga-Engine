# -*- coding: utf-8 -*-
"""27/11 · Al abrir la tienda (o la primera elección), el personaje puesto no se veía: la fila de caras no se
desplazaba hasta él como las de colores, y con 11 caras en 390 px el elegido (Iria, la 5.ª) quedaba fuera a la derecha.
"""
from pathlib import Path

TIENDA = Path(__file__).resolve().parents[1] / "frontend" / "src" / "player" / "avatares3d" / "mixamo" / "TiendaDeRopa.tsx"


def test_la_fila_de_caras_deja_a_la_vista_la_elegida():
    t = TIENDA.read_text(encoding="utf-8")
    assert "querySelector<HTMLElement>('[aria-pressed=\"true\"], [aria-checked=\"true\"]')" in t
    assert '<FilaDeColores activo={aspecto.mx} role="radiogroup" ariaLabel={t.personaje}>' in t
    assert 'className="saga-tienda-fila saga-tienda-carrusel" role="radiogroup"' not in t
    assert "aria-checked={id === aspecto.mx}" in t
