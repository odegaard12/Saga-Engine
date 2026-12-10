# -*- coding: utf-8 -*-
"""10/12/2026, lo que dijo el organizador probando la tienda (los tests leen literales del fuente).

- Paraguas: con él en la mano el encuadre no se acerca al busto (la tela se cortaba por el borde de arriba del lienzo),
  deja holgura a los lados y corre el cuerpo para que quepa entera.
- «Todo cargado es mentira»: con el personaje listo se compilan de fondo los sombreadores de todo lo elegible y la
  tienda dice «Preparando accesorios» con la cuenta hasta que de verdad está todo.
"""
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
MIXAMO = RAIZ / "frontend" / "src" / "player" / "avatares3d" / "mixamo"


def _leer(nombre: str) -> str:
    return (MIXAMO / nombre).read_text(encoding="utf-8")


def test_paraguas_no_se_corta_por_arriba():
    f = _leer("escenaTienda.ts")
    assert "TOPE_CERCA_CON_PARAGUAS" in f
    assert "conParaguas ? Math.min(kBusto, TOPE_CERCA_CON_PARAGUAS) : kBusto" in f
    assert "conParaguas ? Math.max(lado, 0.62) : lado" in f
    assert "const mitad = conParaguas ? 1.3 : 1.04" in f


def test_precarga_real_de_complementos():
    escena = _leer("escenaTienda.ts")
    # sólo programas: sin añadir nada a la escena visible, y sin liberar los materiales (three borraría el programa)
    assert "precalentar(items: readonly Complemento[]" in escena
    assert "r.compileAsync(grupo, camara, escena)" in escena
    assert "Los materiales NO se liberan" in escena
    tienda = _leer("TiendaDeRopa.tsx")
    assert ".precalentar([...puestos, ...mirando, ...resto]" in tienda
    assert "saga-tienda-precarga" in tienda
    textos = _leer("textosTienda.ts")
    assert textos.count("precarga: 'Preparando accesorios'") == 2  # castellano y gallego
    assert ".saga-tienda-precarga" in _leer("tienda.css")
