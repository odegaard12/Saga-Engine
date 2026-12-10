# -*- coding: utf-8 -*-
"""10/12/2026, lo que dijo el organizador probando la tienda (los tests leen literales del fuente).

- Paraguas: con él en la mano el encuadre no se acerca al busto (la tela se cortaba por el borde de arriba del lienzo),
  deja holgura a los lados y corre el cuerpo para que quepa entera.
- Mochilas: el plano de la mochila sigue la inclinacion de la espalda y los tirantes van pegados a la ropa (antes se abrian
  hacia fuera bajo el brazo); el escudo lleva su correa cruzada y cerrada; el sueste cae por detras y los lados.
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


def test_mochilas_pegadas_a_la_espalda_y_sueste_que_cae():
    banco = (RAIZ / "sim" / "playwright-bench" / "harness" / "mixamo4" / "acc.js").read_text(encoding="utf-8")
    motor = (MIXAMO / "motor" / "acc.ts").read_text(encoding="utf-8")
    for f in (banco, motor):  # el motor se genera del banco (portar-motor-mixamo.mjs): tienen que coincidir
        assert "function asentar(Lm, w, h, yC, holgura = .004)" in f
        assert "function inclinar(g, A)" in f
        assert "function tirantes(Lm, G, mt, hebilla, o)" in f
        assert f.count("tirantes(Lm, G, ") == 3  # definicion + mochila + mochila de dia
        assert "Math.pow((1 - Math.cos(t)) / 2, 1.8)" in f  # sueste: ala corta delante, larga y caida detras
        assert "pts.push(new V3(s * (Math.abs(sx) + .05)" not in f  # el abombado de 5 cm hacia fuera, fuera
